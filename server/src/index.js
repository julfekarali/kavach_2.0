import "dotenv/config";
import express from "express";
import cors from "cors";
import { database, firebaseError, admin } from "./firebaseAdmin.js";

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "http://localhost:5173";
app.use(
  cors({ origin: CLIENT_ORIGIN.split(",").map((value) => value.trim()) }),
);
app.use(express.json({ limit: "256kb" }));

const isConfigured = () => Boolean(database);
const dbUnavailable = (res) =>
  res.status(503).json({
    ok: false,
    error: "Firebase Realtime Database is not connected.",
    details: process.env.NODE_ENV === "development" ? firebaseError : undefined,
  });

function safeKey(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value);
}

function asObject(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
}

function pick(obj, ...names) {
  const source = asObject(obj);
  for (const name of names) {
    if (source[name] !== undefined && source[name] !== null) return source[name];
  }
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  const key = Object.keys(source).find((candidate) => wanted.has(candidate.toLowerCase()));
  return key ? source[key] : undefined;
}

function numberOrNull(...values) {
  for (const value of values) {
    if (value === undefined || value === null || value === "") continue;
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function normalizeDevice(deviceId, raw = {}) {
  const item = asObject(raw);
  const info = asObject(pick(item, "Info", "info"));
  const latest = asObject(pick(info, "Latest", "latest") ?? pick(item, "Latest", "latest") ?? item);
  const personal = asObject(pick(info, "Personal", "personal") ?? pick(item, "Personal", "personal") ?? item.personalInfo);

  const gps = asObject(pick(latest, "gps", "GPS", "location", "Location"));
  const personalId = pick(personal, "Id", "ID", "id", "soldierId", "soldier_id");
  const personalName = pick(personal, "Name", "name", "fullName", "full_name");

  return {
    deviceId,
    personalInfo: {
      id: personalId ?? null,
      name: personalName ?? null,
      age: pick(personal, "Age", "age") ?? null,
      height: pick(personal, "Height", "height") ?? null,
      weight: pick(personal, "Weight", "weight") ?? null,
    },
    heartRate: numberOrNull(pick(latest, "heartRate", "heart_rate", "hr", "HeartRate", "Heart_Rate")),
    spo2: numberOrNull(pick(latest, "spo2", "SpO2", "SpO₂", "oxygen", "oxygenLevel")),
    temperature: numberOrNull(pick(latest, "temp", "temperature", "bodyTemperature", "Temperature")),
    movement: pick(latest, "movement", "motion", "activity", "Movement") ?? null,
    latitude: numberOrNull(pick(latest, "latitude", "lat", "Latitude") ?? pick(gps, "latitude", "lat")),
    longitude: numberOrNull(pick(latest, "longitude", "lon", "lng", "Longitude") ?? pick(gps, "longitude", "lon", "lng")),
    prediction: pick(latest, "prediction", "heartbeat_prediction") ?? null,
    predictionProbs: pick(latest, "prediction_probs") ?? null,
    panic: typeof pick(latest, "panic", "Panic") === "boolean" ? pick(latest, "panic", "Panic") : null,
    lastPredictionTime: pick(latest, "last prediction time", "lastPredictionTime") ?? null,
    overrideReason: pick(latest, "override_reason", "overrideReason") ?? null,
    recordedAt: pick(latest, "recordedAt", "timestamp", "updatedAt", "time", "Timestamp") ?? null,
    raw: item,
  };
}

function normalizeHistoryRecord(record = {}) {
  const value = asObject(record);
  const normalized = normalizeDevice("history", value);
  return {
    time: normalized.recordedAt ?? pick(value, "timestamp", "time", "recordedAt") ?? null,
    heartRate: normalized.heartRate,
    spo2: normalized.spo2,
    temperature: normalized.temperature,
  };
}

function requireDeviceToken(req, res, next) {
  const expected = process.env.DEVICE_INGEST_TOKEN;
  if (!expected)
    return res
      .status(503)
      .json({
        ok: false,
        error:
          "Device ingestion is disabled. Configure DEVICE_INGEST_TOKEN in server/.env first.",
      });
  if (req.get("x-device-token") !== expected)
    return res.status(401).json({ ok: false, error: "Invalid device token." });
  next();
}

app.get("/api/health", async (_req, res) => {
  let databaseStatus = "not-configured";
  if (database) {
    try {
      const connection = await database.ref(".info/connected").once("value");
      databaseStatus = connection.val() === true ? "connected" : "configured";
    } catch {
      databaseStatus = "connection-error";
    }
  }
  res.json({
    ok: true,
    service: "KAVACH 2.0 API",
    database: databaseStatus,
    databaseType: "Firebase Realtime Database",
    timestamp: new Date().toISOString(),
  });
});

// Reads the existing database branches without changing their structure.
app.get("/api/kavach/snapshot", async (_req, res) => {
  if (!isConfigured()) return dbUnavailable(res);
  try {
    const [dataSnapshot, predictionsSnapshot] = await Promise.all([
      database.ref("data").once("value"),
      database.ref("predictions").once("value"),
    ]);
    const data = asObject(dataSnapshot.val());
    const deviceEntries = Object.entries(data).filter(
      ([key, value]) => /^ESP32/i.test(key) && value && typeof value === "object",
    );

    const devices = deviceEntries.map(([deviceId, value]) => {
      const info = asObject(pick(asObject(value), "Info", "info"));
      const fallbackLatest = pick(asObject(data.latest), deviceId);
      const fallbackPersonal = pick(asObject(data.Personal_info), deviceId);
      const device = normalizeDevice(deviceId, {
        ...asObject(value),
        Latest: pick(info, "Latest", "latest") ?? fallbackLatest,
        Personal: pick(info, "Personal", "personal") ?? fallbackPersonal,
      });
      const historyNode =
        pick(info, "History", "history") ??
        pick(asObject(data.history), deviceId) ??
        {};
      const historyByDevice = Object.entries(asObject(historyNode))
        .map(([key, record]) => ({ ...normalizeHistoryRecord(record), key }))
        .filter((record) =>
          record.heartRate !== null || record.spo2 !== null || record.temperature !== null
        )
        .sort((a, b) => String(a.time ?? a.key).localeCompare(String(b.time ?? b.key)));
      return { ...device, history: historyByDevice };
    });

    res.json({
      ok: true,
      source: "firebase-realtime-database",
      devices,
      personalInfo: data.Personal_info ?? data.personal_info ?? null,
      latest: data.latest ?? null,
      history: data.history ?? null,
      predictions: predictionsSnapshot.val() ?? null,
      fetchedAt: new Date().toISOString(),
    });
  } catch (error) {
    res.status(500).json({
      ok: false,
      error: "Could not read the KAVACH database.",
      details: error.message,
    });
  }
});

app.get("/api/devices", async (_req, res) => {
  if (!isConfigured()) return dbUnavailable(res);
  try {
    const snapshot = await database.ref("data").once("value");
    const data = asObject(snapshot.val());
    const devices = Object.entries(data)
      .filter(
        ([key, value]) =>
          /^ESP32/i.test(key) && value && typeof value === "object",
      )
      .map(([deviceId, value]) => normalizeDevice(deviceId, value));
    res.json({ ok: true, devices, count: devices.length });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.get("/api/devices/:deviceId", async (req, res) => {
  if (!isConfigured()) return dbUnavailable(res);
  const { deviceId } = req.params;
  if (!safeKey(deviceId) || !/^ESP32/i.test(deviceId))
    return res
      .status(400)
      .json({ ok: false, error: "Invalid ESP32 device ID." });
  try {
    const snapshot = await database.ref(`data/${deviceId}`).once("value");
    if (!snapshot.exists())
      return res.status(404).json({ ok: false, error: "Device not found." });
    res.json({ ok: true, device: normalizeDevice(deviceId, snapshot.val()) });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.get("/api/history/:deviceId", async (req, res) => {
  if (!isConfigured()) return dbUnavailable(res);
  const { deviceId } = req.params;
  if (!safeKey(deviceId) || !/^ESP32/i.test(deviceId)) {
    return res.status(400).json({ ok: false, error: "Invalid ESP32 device ID." });
  }
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
  try {
    const [deviceHistory, legacyHistory] = await Promise.all([
      database.ref(`data/${deviceId}/Info/History`).limitToLast(limit).once("value"),
      database.ref(`data/history/${deviceId}`).limitToLast(limit).once("value"),
    ]);
    const selected = deviceHistory.exists() ? deviceHistory : legacyHistory;
    const history = Object.entries(asObject(selected.val()))
      .map(([key, record]) => ({ ...normalizeHistoryRecord(record), key }))
      .filter((record) =>
        record.heartRate !== null || record.spo2 !== null || record.temperature !== null
      );
    res.json({ ok: true, deviceId, history, count: history.length });
  } catch (error) {
    res.status(500).json({ ok: false, error: "Could not read device history.", details: error.message });
  }
});

// Optional ingestion endpoint for ESP32 firmware. Existing device writes are not changed by this API.
app.post("/api/ingest/:deviceId", requireDeviceToken, async (req, res) => {
  if (!isConfigured()) return dbUnavailable(res);
  const { deviceId } = req.params;
  if (!safeKey(deviceId) || !/^ESP32/i.test(deviceId))
    return res
      .status(400)
      .json({ ok: false, error: "Invalid ESP32 device ID." });
  const body = asObject(req.body);
  const numericFields = ["heartRate", "spo2", "temperature"];
  for (const field of numericFields) {
    if (body[field] !== undefined && !Number.isFinite(Number(body[field]))) {
      return res
        .status(400)
        .json({ ok: false, error: `${field} must be numeric.` });
    }
  }
  if (
    body.heartRate != null &&
    (Number(body.heartRate) < 0 || Number(body.heartRate) > 300)
  )
    return res
      .status(400)
      .json({ ok: false, error: "heartRate is outside accepted bounds." });
  if (body.spo2 != null && (Number(body.spo2) < 0 || Number(body.spo2) > 100))
    return res
      .status(400)
      .json({ ok: false, error: "spo2 is outside accepted bounds." });
  if (
    body.temperature != null &&
    (Number(body.temperature) < 20 || Number(body.temperature) > 50)
  )
    return res
      .status(400)
      .json({ ok: false, error: "temperature is outside accepted bounds." });

  const reading = {
    ...body,
    heartRate: body.heartRate == null ? null : Number(body.heartRate),
    spo2: body.spo2 == null ? null : Number(body.spo2),
    temperature: body.temperature == null ? null : Number(body.temperature),
    deviceId,
    recordedAt: body.recordedAt || new Date().toISOString(),
    receivedAt: admin.database.ServerValue.TIMESTAMP,
  };
  try {
    const updates = {};
    // Update only supplied fields so other existing ESP32 keys (panic, prediction, etc.) survive.
    for (const [key, value] of Object.entries(body)) {
      if (value !== undefined) updates[`data/${deviceId}/${key}`] = value;
    }
    updates[`data/${deviceId}/deviceId`] = deviceId;
    updates[`data/${deviceId}/recordedAt`] = reading.recordedAt;
    updates[`data/${deviceId}/receivedAt`] = reading.receivedAt;
    updates[`data/latest/${deviceId}`] = reading;
    const historyRef = database.ref(`data/history/${deviceId}`).push();
    updates[`data/history/${deviceId}/${historyRef.key}`] = reading;
    await database.ref().update(updates);
    res
      .status(201)
      .json({
        ok: true,
        deviceId,
        historyId: historyRef.key,
        recordedAt: reading.recordedAt,
      });
  } catch (error) {
    res
      .status(500)
      .json({
        ok: false,
        error: "Could not save sensor reading.",
        details: error.message,
      });
  }
});

app.use((error, _req, res, _next) => {
  console.error("Unhandled API error:", error);
  res.status(500).json({ ok: false, error: "Unexpected server error." });
});

app.listen(PORT, () =>
  console.log(`KAVACH 2.0 API running on http://localhost:${PORT}`),
);
