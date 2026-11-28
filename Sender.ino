// ======================================================
// Health Monitor — Merged Firmware
// Sensors : MAX30102 (BPM + SpO2), DS18B20 (Temp),
//           MPU6050 (Accel/Gyro), GPS, Panic Button
// Output  : LoRa @ 433 MHz
// ======================================================

#include <Wire.h>
#include <SPI.h>
#include <LoRa.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <TinyGPS++.h>
#include <MAX30105.h>
#include "heartRate.h"
#include "spo2_algorithm.h"

// ======================================================
// MAX30102 — Sensor
// ======================================================
MAX30105 particleSensor;

// ---- BPM ----
const byte RATE_SIZE = 8;
byte       rates[RATE_SIZE];
byte       rateSpot  = 0;
long       lastBeat  = 0;
float      currentBPM = 0;
int        averageBPM  = 0;

// ---- SpO2 ----
uint32_t irBuffer[100];
uint32_t redBuffer[100];

int32_t spo2        = 0;
int8_t  validSPO2   = 0;
int32_t hrMaxim     = 0;   // HR from Maxim algorithm (sanity-check value)
int8_t  validHR     = 0;

bool     spo2Ready      = false;  // true after initial buffer fill
unsigned long lastSpo2Calc = 0;

// ======================================================
// DS18B20 — Temperature
// ======================================================
#define ONE_WIRE_BUS 4

OneWire          oneWire(ONE_WIRE_BUS);
DallasTemperature sensors(&oneWire);

float tempC = 0;

// ======================================================
// MPU6050 — Accelerometer / Gyroscope
// ======================================================
int16_t ax = 0, ay = 0, az = 0;
int16_t gx = 0, gy = 0, gz = 0;
float   gxr = 0, gyr = 0, gzr = 0;

// ======================================================
// GPS
// ======================================================
TinyGPSPlus gps;
float lat = 0, lon = 0, alt = 0;

// ======================================================
// Panic Button
// ======================================================
#define BTN 13
bool panic = false;

// ======================================================
// LoRa
// ======================================================
#define LORA_SS   5
#define LORA_RST  14
#define LORA_DIO0 2

// ======================================================
// Timers
// ======================================================
unsigned long tempTimer = 0;
unsigned long mpuTimer  = 0;
unsigned long sendTimer = 0;

// ======================================================
// SETUP
// ======================================================
void setup() {
  Serial.begin(115200);

  // ---------- I2C ----------
  Wire.begin(21, 22);

  // ---------- MAX30102 ----------
  if (!particleSensor.begin(Wire, I2C_SPEED_FAST)) {
    Serial.println("MAX30102 FAILED — check wiring");
    while (1);
  }
  Serial.println("MAX30102 READY");

  particleSensor.setup(
    60,    // LED brightness
    4,     // sample average
    2,     // mode: Red + IR
    100,   // sample rate (Hz)
    411,   // pulse width
    4096   // ADC range
  );
  particleSensor.setPulseAmplitudeRed(0x1F);
  particleSensor.setPulseAmplitudeGreen(0);

  // ---- Fill initial 100-sample SpO2 buffer ----
  Serial.println("Filling SpO2 buffer...");
  for (int i = 0; i < 100; i++) {
    while (!particleSensor.available()) particleSensor.check();
    redBuffer[i] = particleSensor.getRed();
    irBuffer[i]  = particleSensor.getIR();
    particleSensor.nextSample();
  }
  maxim_heart_rate_and_oxygen_saturation(
    irBuffer, 100, redBuffer,
    &spo2, &validSPO2,
    &hrMaxim, &validHR
  );
  spo2Ready = true;
  Serial.println("SpO2 buffer ready");

  // ---------- DS18B20 ----------
  sensors.begin();

  // ---------- MPU6050 ----------
  Wire.beginTransmission(0x68);
  Wire.write(0x6B);  // power management register
  Wire.write(0);     // wake up
  Wire.endTransmission(true);

  // ---------- GPS ----------
  Serial2.begin(9600, SERIAL_8N1, 16, 17);

  // ---------- Panic Button ----------
  pinMode(BTN, INPUT_PULLUP);

  // ---------- LoRa ----------
  SPI.begin(18, 19, 23, LORA_SS);
  LoRa.setPins(LORA_SS, LORA_RST, LORA_DIO0);
  if (!LoRa.begin(433E6)) {
    Serial.println("LoRa FAILED!");
    while (1);
  }

  Serial.println("SYSTEM READY");
}

// ======================================================
// LOOP
// ======================================================
void loop() {
  readMAX30102Task();
  readTempTask();
  readMPUTask();
  readGPSTask();
  panicTask();
  loraSendTask();
}

// ======================================================
// MAX30102 TASK
// Real-time BPM (beat detection) + SpO2 (Maxim algorithm,
// updated every second with a sliding 100-sample window)
// ======================================================
void readMAX30102Task() {
  particleSensor.check();

  long irValue = particleSensor.getIR();

  // ---- No finger ----
  if (irValue < 50000) {
    return;  // skip processing; values remain at last valid reading
  }

  // ---- Real-time beat detection ----
  if (checkForBeat(irValue)) {
    long delta = millis() - lastBeat;
    lastBeat   = millis();

    currentBPM = 60.0 / (delta / 1000.0);

    if (currentBPM > 20 && currentBPM < 255) {
      rates[rateSpot++] = (byte)currentBPM;
      rateSpot %= RATE_SIZE;

      averageBPM = 0;
      for (byte x = 0; x < RATE_SIZE; x++) averageBPM += rates[x];
      averageBPM /= RATE_SIZE;
    }
  }

  // ---- SpO2 update every second ----
  if (spo2Ready && (millis() - lastSpo2Calc > 1000)) {
    lastSpo2Calc = millis();

    // Shift buffer: drop oldest 25, keep newest 75
    for (byte i = 25; i < 100; i++) {
      redBuffer[i - 25] = redBuffer[i];
      irBuffer[i - 25]  = irBuffer[i];
    }

    // Collect 25 fresh samples
    for (byte i = 75; i < 100; i++) {
      while (!particleSensor.available()) particleSensor.check();
      redBuffer[i] = particleSensor.getRed();
      irBuffer[i]  = particleSensor.getIR();
      particleSensor.nextSample();
    }

    maxim_heart_rate_and_oxygen_saturation(
      irBuffer, 100, redBuffer,
      &spo2, &validSPO2,
      &hrMaxim, &validHR
    );

    // Debug output
    Serial.print("BPM: ");    Serial.print(currentBPM, 0);
    Serial.print(" | Avg: "); Serial.print(averageBPM);
    Serial.print(" | SpO2: ");
    if (validSPO2) { Serial.print(spo2); Serial.print("%"); }
    else           { Serial.print("---"); }
    Serial.print(" | HR(Maxim): ");
    if (validHR) Serial.println(hrMaxim);
    else         Serial.println("---");
  }
}

// ======================================================
// TEMPERATURE TASK (every 1 s)
// ======================================================
void readTempTask() {
  if (millis() - tempTimer >= 1000) {
    sensors.requestTemperatures();
    float t = sensors.getTempCByIndex(0);
    if (t != DEVICE_DISCONNECTED_C) tempC = t;
    tempTimer = millis();
  }
}

// ======================================================
// MPU6050 TASK (every 200 ms)
// ======================================================
void readMPUTask() {
  if (millis() - mpuTimer >= 200) {
    Wire.beginTransmission(0x68);
    Wire.write(0x3B);  // start at ACCEL_XOUT_H
    if (Wire.endTransmission(false) == 0 &&
        Wire.requestFrom(0x68, 14, true) == 14) {

      ax = Wire.read() << 8 | Wire.read();
      ay = Wire.read() << 8 | Wire.read();
      az = Wire.read() << 8 | Wire.read();
      Wire.read(); Wire.read();  // skip onboard temp
      gx = Wire.read() << 8 | Wire.read();
      gy = Wire.read() << 8 | Wire.read();
      gz = Wire.read() << 8 | Wire.read();

      gxr = gx / 131.0;
      gyr = gy / 131.0;
      gzr = gz / 131.0;
    }
    mpuTimer = millis();
  }
}

// ======================================================
// GPS TASK (continuous read)
// ======================================================
void readGPSTask() {
  while (Serial2.available()) gps.encode(Serial2.read());

  if (gps.location.isValid()) {
    lat = gps.location.lat();
    lon = gps.location.lng();
  }
  if (gps.altitude.isValid()) {
    alt = gps.altitude.meters();
  }
}

// ======================================================
// PANIC BUTTON TASK
// ======================================================
void panicTask() {
  panic = (digitalRead(BTN) == LOW);
}

// ======================================================
// LORA SEND TASK (every 2 s)
// ======================================================
void loraSendTask() {
  if (millis() - sendTimer >= 2000) {

    // Use averageBPM for transmission (more stable than currentBPM)
    String data =
      "HB:"   + String(hrMaxim) +
      ",SpO2:" + (validSPO2 ? String(spo2) : String("--")) +
      ",T:"   + String(tempC,  2) +
      ",AX:"  + String(ax) +
      ",AY:"  + String(ay) +
      ",AZ:"  + String(az) +
      ",GXr:" + String(gxr, 2) +
      ",GYr:" + String(gyr, 2) +
      ",GZr:" + String(gzr, 2) +
      ",LAT:" + String(lat, 6) +
      ",LON:" + String(lon, 6) +
      ",ALT:" + String(alt, 2) +
      ",P:"   + String(panic ? 1 : 0);

    LoRa.beginPacket();
    LoRa.print(data);
    LoRa.endPacket();

    Serial.println("Sent: " + data);

    sendTimer = millis();
  }
}
