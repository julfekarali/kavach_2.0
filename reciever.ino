#include <SPI.h>
#include <LoRa.h>
#include <WiFi.h>
#include <WebServer.h>
#include <HTTPClient.h>
#include <time.h>


// ---------- LoRa Pins ----------
#define SS   5
#define RST  14
#define DIO0 2

#define SCK  18
#define MISO 19
#define MOSI 23

// ---------- WiFi ----------
const char* ssid = "Galaxy A17 5G";
const char* password = "Ankitkumar";

// ---------- Time ----------
const char* ntpServer = "pool.ntp.org";
const long gmtOffset_sec = 19800; // IST = UTC+5:30
const int daylightOffset_sec = 0;


// ---------- Firebase ----------
String firebaseURL = "https://kavach-x-default-rtdb.firebaseio.com/data/latest.json";

// ---------- Web Server ----------
WebServer server(80);

// ---------- Data ----------
float hb=0, spo2=0, temp=0;
float ax=0, ay=0, az=0;
float gxr=0, gyr=0, gzr=0;
float lat=0, lon=0, alt=0;
bool panic=false;

// ---------- HTML ----------
String page(){
return R"rawliteral(
<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-black text-white p-4">

<h1 class="text-3xl text-center mb-4">💓 Health Monitor</h1>

<div class="grid grid-cols-2 gap-4">

<div class="bg-gray-800 p-4 text-center rounded">
<p>Heart</p><h2 id="hb">0</h2></div>

<div class="bg-gray-800 p-4 text-center rounded">
<p>SpO₂</p><h2 id="spo2">0</h2></div>

<div class="bg-gray-800 p-4 text-center rounded">
<p>Temp</p><h2 id="temp">0</h2></div>

<div class="bg-gray-800 p-4 col-span-2 text-center rounded">
<p>Acceleration</p><h2 id="acc">0</h2></div>

<div class="bg-gray-800 p-4 col-span-2 text-center rounded">
<p>Angular</p><h2 id="gyro">0</h2></div>

<div class="bg-gray-800 p-4 col-span-2 text-center rounded">
<p>GPS</p><h2 id="gps">--</h2></div>

<div class="bg-gray-800 p-4 col-span-2 text-center rounded">
<p>Altitude</p><h2 id="alt">0</h2></div>

<div id="panic" class="hidden bg-red-600 p-4 col-span-2 text-center animate-pulse">
🚨 PANIC ALERT 🚨</div>

</div>

<script>
setInterval(async()=>{
let d=await fetch('/data').then(r=>r.json());

hb.innerText=d.hb;
spo2.innerText=d.spo2+" %";
temp.innerText=d.temp+" °C";
acc.innerText=d.ax+","+d.ay+","+d.az;
gyro.innerText=d.gxr+","+d.gyr+","+d.gzr;
gps.innerText=d.lat+","+d.lon;
alt.innerText=d.alt+" m";

if(d.panic) panic.classList.remove("hidden");
else panic.classList.add("hidden");

},1000);
</script>

</body>
</html>
)rawliteral";
}

// ---------- Parse ----------
float getVal(String s,String key){
  int i=s.indexOf(key);
  if(i<0)return 0;
  i+=key.length();
  int j=s.indexOf(",",i);
  if(j<0)j=s.length();
  return s.substring(i,j).toFloat();
}

void parse(String s){
  hb=getVal(s,"HB:");
  spo2=getVal(s,"SpO2:");
  temp=getVal(s,"T:");
  ax=getVal(s,"AX:");
  ay=getVal(s,"AY:");
  az=getVal(s,"AZ:");
  gxr=getVal(s,"GXr:");
  gyr=getVal(s,"GYr:");
  gzr=getVal(s,"GZr:");
  lat=getVal(s,"LAT:");
  lon=getVal(s,"LON:");
  alt=getVal(s,"ALT:");
  panic=getVal(s,"P:")==1;
}

String getTimeStamp(){

  struct tm timeinfo;

  if(!getLocalTime(&timeinfo)){
    return "unknown";
  }

  char buffer[30];

  strftime(buffer,sizeof(buffer),
           "%Y-%m-%d_%H-%M-%S",
           &timeinfo);

  return String(buffer);
}

// ---------- Firebase ----------
void sendToFirebase(){

  if(WiFi.status()==WL_CONNECTED){

    // ---------- Create JSON ----------
    String json="{";

    json+="\"heartRate\":"+String(hb)+",";
    json+="\"spo2\":"+String(spo2)+",";
    json+="\"temp\":"+String(temp)+",";

    json+="\"ax\":"+String(ax)+",";
    json+="\"ay\":"+String(ay)+",";
    json+="\"az\":"+String(az)+",";

    json+="\"gxr\":"+String(gxr)+",";
    json+="\"gyr\":"+String(gyr)+",";
    json+="\"gzr\":"+String(gzr)+",";

    json+="\"lat\":"+String(lat,6)+",";
    json+="\"lon\":"+String(lon,6)+",";

    json+="\"alt\":"+String(alt)+",";

    json+="\"panic\":" + String(panic ? "true":"false") + ",";

    json+="\"timestamp\":\""+getTimeStamp()+"\"";

    json+="}";

    // =====================================================
    // 1. UPDATE LATEST DATA
    // =====================================================

    HTTPClient http;

    String latestURL =
    "https://kavach-x-default-rtdb.firebaseio.com/data/latest.json";

    http.begin(latestURL);

    http.addHeader("Content-Type","application/json");

    int code = http.PUT(json);

    Serial.print("Latest Upload: ");
    Serial.println(code);

    http.end();

    // =====================================================
    // 2. SAVE HISTORY
    // =====================================================

    HTTPClient http2;

    String historyURL =
    "https://kavach-x-default-rtdb.firebaseio.com/data/history/";

    historyURL += getTimeStamp();

    historyURL += ".json";

    http2.begin(historyURL);

    http2.addHeader("Content-Type","application/json");

    int code2 = http2.PUT(json);

    Serial.print("History Upload: ");
    Serial.println(code2);

    http2.end();
  }
}

// ---------- WiFi ----------
void connectWiFi(){
  WiFi.begin(ssid,password);
  Serial.print("Connecting");

  while(WiFi.status()!=WL_CONNECTED){
    delay(500);
    Serial.print(".");
  }

  Serial.println("\nConnected!");
  Serial.println(WiFi.localIP());

  configTime(gmtOffset_sec, daylightOffset_sec, ntpServer);

Serial.println("Waiting for NTP Time...");

struct tm timeinfo;

while(!getLocalTime(&timeinfo)){
  Serial.print(".");
  delay(500);
}

Serial.println("\nTime Synced!");
}

// ---------- Setup ----------
void setup(){
  Serial.begin(115200);

  connectWiFi();

  SPI.begin(SCK,MISO,MOSI,SS);
  LoRa.setPins(SS,RST,DIO0);

  if(!LoRa.begin(433E6)){
    Serial.println("LoRa FAIL");
    while(1);
  }

  // 🔥 FIXED SETTINGS
  LoRa.setSpreadingFactor(7);
  LoRa.setSignalBandwidth(125E3);
  LoRa.setCodingRate4(5);
  LoRa.enableCrc();

  Serial.println("LoRa Ready");

  server.on("/",[]{server.send(200,"text/html",page());});

  server.on("/data",[]{
    String json="{";
    json+="\"hb\":"+String(hb)+",";
    json+="\"spo2\":"+String(spo2)+",";
    json+="\"temp\":"+String(temp)+",";
    json+="\"ax\":"+String(ax)+",";
    json+="\"ay\":"+String(ay)+",";
    json+="\"az\":"+String(az)+",";
    json+="\"gxr\":"+String(gxr)+",";
    json+="\"gyr\":"+String(gyr)+",";
    json+="\"gzr\":"+String(gzr)+",";
    json+="\"lat\":"+String(lat,6)+",";
    json+="\"lon\":"+String(lon,6)+",";
    json+="\"alt\":"+String(alt)+",";
    json+="\"panic\":"+String(panic);
    json+="}";
    server.send(200,"application/json",json);
  });

  server.begin();
}

// ---------- Loop ----------
void loop(){

  server.handleClient();

  int p=LoRa.parsePacket();

  if(p){
    String data="";

    while(LoRa.available()){
      data+=(char)LoRa.read();
    }

    Serial.println("Received: "+data);

    parse(data);

    sendToFirebase();
  }
}