import { useEffect, useMemo, useState } from "react";

import {
  Activity,
  AlertTriangle,
  MapPin as MapPinIcon,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  BrainCircuit,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Clock3,
  Cpu,
  Download,
  FileBarChart2,
  Footprints,
  HeartPulse,
  LayoutDashboard,
  PanelLeft,
  PanelLeftClose,
  PanelLeftOpen,
  Moon,
  MoreHorizontal,
  Plus,
  Radio,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Siren,
  SlidersHorizontal,
  Thermometer,
  UserRound,
  Users,
  Wifi,
  WifiOff,
  X,
  Droplets,
  Zap,
  RefreshCw,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import L from "leaflet";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";

const chartSeed = [];
const navItems = [
  {
    id: "overview",
    label: "Overview",
    icon: LayoutDashboard,
    group: "COMMAND",
  },
  { id: "personnel", label: "Personnel", icon: Users, group: "COMMAND" },
  {
    id: "monitoring",
    label: "Health monitoring",
    icon: Activity,
    group: "MONITORING",
  },
  {
    id: "locations",
    label: "Live location map",
    icon: MapPinIcon,
    group: "MONITORING",
  },
  { id: "alerts", label: "Alerts & events", icon: Bell, group: "MONITORING" },
  {
    id: "intelligence",
    label: "ML intelligence",
    icon: BrainCircuit,
    group: "MONITORING",
  },
  { id: "devices", label: "Device management", icon: Cpu, group: "SYSTEM" },
  { id: "reports", label: "Reports", icon: FileBarChart2, group: "SYSTEM" },
  { id: "settings", label: "Settings", icon: Settings, group: "SYSTEM" },
];
function timeNow() {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}
function hasSensorValue(value) {
  if (value === null || value === undefined || value === "") return false;
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0;
}
function readField(source, ...names) {
  if (!source || typeof source !== "object") return undefined;
  const entries = Object.entries(source);
  for (const name of names) {
    const found = entries.find(
      ([key]) => key.toLowerCase() === name.toLowerCase(),
    );
    if (found && found[1] !== null && found[1] !== undefined && found[1] !== "")
      return found[1];
  }
  return undefined;
}
function readPositive(...values) {
  return values.find((value) => hasSensorValue(value)) ?? null;
}
function statusFor(p) {
  if (p.panic === true) return "Panic alert";
  const values = [p.heartRate, p.spo2, p.temperature];
  return values.some(hasSensorValue) ? "Live data" : "No data";
}
function showValue(value, digits = null) {
  if (value === null || value === undefined || value === "") return "—";
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return String(value);
  return digits === null ? String(numeric) : numeric.toFixed(digits);
}
function Badge({ children, tone = "neutral" }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
function Metric({ label, value, unit, icon: Icon, tone, delta, caption }) {
  return (
    <article className="metric-card">
      <div className="metric-top">
        <span>{label}</span>
        <span className={`metric-icon ${tone}`}>
          <Icon size={18} />
        </span>
      </div>
      <div className="metric-value">
        {value}
        <small>{unit}</small>
      </div>
      <div className="metric-bottom">
        <span className="metric-delta">
          <ArrowUpRight size={13} />
          {delta}
        </span>
        <span>{caption}</span>
      </div>
    </article>
  );
}
function PanelTitle({ title, sub, action }) {
  return (
    <div className="panel-title">
      <div>
        <h3>{title}</h3>
        {sub && <p>{sub}</p>}
      </div>
      {action}
    </div>
  );
}
function EmptyNote({ children }) {
  return <div className="empty-note">{children}</div>;
}

export default function App() {
  const [page, setPage] = useState("overview");
  const [people, setPeople] = useState([]);
  const [mlPredictions, setMlPredictions] = useState([]);
  const [mlStatus, setMlStatus] = useState("checking");
  const [alerts, setAlerts] = useState([]);
  const [history, setHistory] = useState(chartSeed);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [selectedPerson, setSelectedPerson] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState("");
  const [newId, setNewId] = useState("");
  const [newUnit, setNewUnit] = useState("Alpha Company");
  const [notice, setNotice] = useState("Firebase device data is being loaded.");
  const [clock, setClock] = useState(new Date());
  const [backendStatus, setBackendStatus] = useState("checking");
  const [liveDevices, setLiveDevices] = useState([]);
  const [alertFilter, setAlertFilter] = useState("All");
  const [settings, setSettings] = useState({
    notifications: true,
    compact: false,
    lowPower: false,
  });
  const [mobileNav, setMobileNav] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [showNotifications, setShowNotifications] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  // Poll the Express API for the existing Firebase Realtime Database snapshot.
  // If the backend is unavailable, keep the prototype roster visible but mark it as demo data.
  useEffect(() => {
    const apiBase = (
      import.meta.env.VITE_API_BASE_URL || "http://localhost:5000"
    ).replace(/\/$/, "");

    const loadMLPredictions = async () => {
      try {
        const response = await fetch(`${apiBase}/api/ml-predictions`);

        if (!response.ok) throw new Error("Failed to fetch predictions");

        const result = await response.json();

        if (!result.ok) throw new Error("ML data unavailable");

        setMlPredictions(result.predictions || []);
        setMlStatus("connected");
      } catch (error) {
        console.error("ML prediction error:", error);
        setMlStatus("offline");
      }
    };

    loadMLPredictions();

    const timer = setInterval(loadMLPredictions, 5000);

    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    const apiBase = (
      import.meta.env.VITE_API_BASE_URL || "http://localhost:5000"
    ).replace(/\/$/, "");

    const loadLiveSnapshot = async () => {
      try {
        const response = await fetch(`${apiBase}/api/kavach/snapshot`);
        if (!response.ok) throw new Error(`API returned ${response.status}`);
        const payload = await response.json();
        if (!payload.ok)
          throw new Error(payload.error || "Could not load live data");
        if (!active) return;

        // Keep raw live device records separate from the illustrative roster.
        // Do not associate ESP32 IDs with sample soldier names until Personal_info
        // has been inspected and the real device-to-person mapping is confirmed.
        const latest = payload.latest || {};
        const personal = payload.personalInfo || {};

        const devices = Object.keys(latest).length
          ? [
              {
                deviceId: payload.devices?.[0]?.deviceId || "Latest Device",
                personalInfo: {
                  id: personal.ID || personal.Id || personal.id,
                  name: personal.Name || personal.name,
                  age: personal.Age || personal.age,
                  height: personal.Height || personal.height,
                  weight: personal.Weight || personal.weight,
                },
                heartRate: latest.heartRate,
                spo2: latest.spo2,
                temperature: latest.temp,
                panic: latest.panic,
                latitude: latest.lat,
                longitude: latest.lon,
                recordedAt: latest.timestamp,
                movement: latest.movement || "—",
                raw: { Latest: latest },
              },
            ]
          : payload.devices || [];

        setLiveDevices(devices);
        const formattedDevices = devices.map((device, index) => {
          const rawInfo = device.raw?.Info || device.raw?.info || {};
          const latest =
            readField(rawInfo, "Latest") ||
            device.latest ||
            device.Latest ||
            {};
          const personal =
            device.personalInfo ||
            readField(rawInfo, "Personal") ||
            device.personal ||
            {};

          const heartRate = readPositive(
            device.heartRate,
            readField(latest, "heartRate", "hr", "pulse"),
          );
          const spo2 = readPositive(
            device.spo2,
            readField(latest, "spo2", "oxygen", "oxygenSaturation"),
          );
          const temperature = readPositive(
            device.temperature,
            readField(latest, "temperature", "temp", "bodyTemperature"),
          );
          const latitude =
            readField(device, "latitude", "lat") ??
            readField(latest, "latitude", "lat");
          const longitude =
            readField(device, "longitude", "lon", "lng") ??
            readField(latest, "longitude", "lon", "lng");
          const panicValue =
            readField(device, "panic", "panicButton") ??
            readField(latest, "panic", "panicButton");
          const panic =
            panicValue === true ||
            panicValue === 1 ||
            String(panicValue).toLowerCase() === "true";

          const person = {
            soldierId:
              readField(personal, "id", "soldierId", "personnelId") ||
              device.deviceId ||
              `DEVICE-${index + 1}`,
            name:
              readField(personal, "name", "fullName") || "Unassigned Soldier",
            rank: "—",
            unit: "—",
            assignment: "—",
            age: null,
            height: null,
            weight: null,
            heartRate,
            spo2,
            temperature,
            movement:
              readField(device, "movement") ??
              readField(latest, "movement", "activity") ??
              "—",
            device: device.deviceId || `Unknown device ${index + 1}`,
            latitude: latitude ?? null,
            longitude: longitude ?? null,
            panic,
            lastSeen:
              device.recordedAt ||
              readField(latest, "timestamp", "recordedAt", "time") ||
              "—",
          };
          person.status = statusFor(person);
          return person;
        });

        setPeople(formattedDevices);
        const historyRows = devices
          .flatMap((device) => {
            const rows = device.history || device.raw?.Info?.History || [];
            const list = Array.isArray(rows)
              ? rows.map((row, index) => ({
                  ...row,
                  key: row.key || String(index),
                }))
              : Object.entries(rows).map(([key, row]) => ({ ...row, key }));
            return list.map((row) => ({
              time: row.time || row.timestamp || row.recordedAt || row.key,
              heartRate: readField(row, "heartRate", "hr", "pulse") ?? null,
              spo2:
                readField(row, "spo2", "oxygen", "oxygenSaturation") ?? null,
              temperature:
                readField(row, "temperature", "temp", "bodyTemperature") ??
                null,
            }));
          })
          .filter(
            (row) =>
              hasSensorValue(row.heartRate) ||
              hasSensorValue(row.spo2) ||
              hasSensorValue(row.temperature),
          )
          .sort((a, b) => String(a.time).localeCompare(String(b.time)))
          .slice(-50)
          .map((row) => ({
            ...row,
            time: Number.isNaN(Date.parse(row.time))
              ? String(row.time)
              : new Date(row.time).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                }),
          }));
        setHistory(historyRows);
        setBackendStatus("connected");
      } catch (error) {
        if (active) {
          setBackendStatus("offline");
          setNotice(`Firebase API error: ${error.message}`);
        }
      }
    };

    loadLiveSnapshot();
    const timer = setInterval(loadLiveSnapshot, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  const normal = people.filter((p) => p.status === "Live data").length;
  const review = people.filter((p) => p.status === "No data").length;
  const critical = people.filter((p) => p.panic === true).length;
  const avg = (key) => {
    const values = people
      .map((p) => p[key])
      .filter(
        (value) =>
          value !== null &&
          value !== undefined &&
          Number.isFinite(Number(value)),
      );
    return values.length
      ? values.reduce((sum, value) => sum + Number(value), 0) / values.length
      : null;
  };
  const visiblePeople = useMemo(
    () =>
      people.filter(
        (p) =>
          (filter === "All" || p.status === filter) &&
          `${p.name} ${p.soldierId} ${p.unit}`
            .toLowerCase()
            .includes(query.toLowerCase()),
      ),
    [people, filter, query],
  );
  const openAlerts = alerts.filter((a) => !a.ack);
  const go = (id) => {
    setPage(id);
    setMobileNav(false);
    setSelectedPerson(null);
    setShowNotifications(false);
  };
  const exportCsv = () => {
    const rows = [
      [
        "Soldier ID",
        "Name",
        "Unit",
        "Heart Rate BPM",
        "SpO2 %",
        "Temperature C",
        "Movement",
        "Status",
      ],
      ...people.map((p) => [
        p.soldierId,
        p.name,
        p.unit,
        p.heartRate,
        p.spo2,
        p.temperature,
        p.movement,
        p.status,
      ]),
    ];
    const csv = rows
      .map((r) =>
        r.map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(","),
      )
      .join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "kavach-2-personnel-report.csv";
    a.click();
    URL.revokeObjectURL(url);
    setNotice("A CSV report was generated from the latest Firebase readings.");
  };
  const ackAlert = (id) =>
    setAlerts((old) => old.map((a) => (a.id === id ? { ...a, ack: true } : a)));
  const addPerson = () => {
    if (!newName.trim() || !newId.trim()) return;
    setPeople((old) => [
      ...old,
      {
        soldierId: newId.trim().toUpperCase(),
        name: newName.trim(),
        rank: "Sepoy",
        unit: newUnit,
        assignment: "Unassigned",
        heartRate: 76,
        spo2: 98,
        temperature: 36.8,
        movement: "No activity",
        device: "Not paired",
        lastSeen: "Not connected",
        status: "Normal",
      },
    ]);
    setNewName("");
    setNewId("");
    setShowAdd(false);
    setNotice("Personnel profile added to the local demo list.");
  };
  const pageTitle = navItems.find((n) => n.id === page)?.label || "Overview";

  return (
    <div
      className={`app-shell ${settings.compact ? "compact" : ""} ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}
    >
      <aside className={`sidebar ${mobileNav ? "open" : ""}`}>
        <div className="brand">
          <button
            type="button"
            className="brand-emblem brand-emblem-button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={
              sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"
            }
          >
            <ShieldCheck size={22} />
          </button>
          <div>
            <b>
              KAVACH <i>2.0</i>
            </b>
            <small>PERSONNEL HEALTH SYSTEM</small>
          </div>
          <button className="mobile-close" onClick={() => setMobileNav(false)}>
            <X size={18} />
          </button>
        </div>
        <div className="unit-switch">
          <div className="unit-symbol">A</div>
          <div>
            <b>Field Operations</b>
            <small>Western Command</small>
          </div>
          <ChevronDown size={15} />
        </div>
        {["COMMAND", "MONITORING", "SYSTEM"].map((group) => (
          <div className="nav-group" key={group}>
            <div className="nav-label">{group}</div>
            {navItems
              .filter((n) => n.group === group)
              .map((item) => (
                <button
                  key={item.id}
                  className={`nav-link ${page === item.id ? "active" : ""}`}
                  onClick={() => go(item.id)}
                >
                  <item.icon size={17} />
                  <span>{item.label}</span>
                  {item.id === "alerts" && openAlerts.length > 0 && (
                    <em>{openAlerts.length}</em>
                  )}
                </button>
              ))}
          </div>
        ))}
        <div className="sidebar-bottom">
          <div className="demo-status">
            <span className="status-led" />
            <div>
              <b>Firebase workspace</b>
              <small>Live database monitoring</small>
            </div>
          </div>
          <div className="sidebar-user">
            <div className="user-avatar">OP</div>
            <div>
              <b>Operations Admin</b>
              <small>System administrator</small>
            </div>
            <MoreHorizontal size={17} />
          </div>
        </div>
      </aside>
      {mobileNav && (
        <button
          className="mobile-scrim"
          onClick={() => setMobileNav(false)}
          aria-label="Close navigation"
        />
      )}
      <div className="main-shell">
        <header className="mobile-appbar">
          <div className="mobile-appbar-row">
            <button
              className="mobile-brand-button"
              onClick={() => setMobileNav((v) => !v)}
              aria-label="Toggle Kavach sidebar"
              aria-expanded={mobileNav}
            >
              <span className="mobile-brand-emblem">
                <ShieldCheck size={22} />
              </span>
              <span className="mobile-brand-copy">
                KAVACH <i>2.0</i>
              </span>
            </button>

            <div className="mobile-appbar-actions">
              <button
                className={`mobile-appbar-icon ${mobileSearchOpen ? "active" : ""}`}
                title="Search"
                aria-label="Open search"
                onClick={() => setMobileSearchOpen((v) => !v)}
              >
                <Search size={21} />
              </button>

              <button
                className="mobile-appbar-icon"
                title={mobileNav ? "Close sidebar" : "Open sidebar"}
                aria-label={mobileNav ? "Close sidebar" : "Open sidebar"}
                aria-expanded={mobileNav}
                onClick={() => setMobileNav((v) => !v)}
              >
                {mobileNav ? (
                  <PanelLeftClose size={21} />
                ) : (
                  <PanelLeftOpen size={21} />
                )}
              </button>
            </div>
          </div>
          {mobileSearchOpen && (
            <div className="mobile-search-panel">
              <div className="mobile-search-input-wrap">
                <Search size={17} />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search pages or personnel..."
                  aria-label="Search pages or personnel"
                />
                <button
                  onClick={() => {
                    setQuery("");
                    setMobileSearchOpen(false);
                  }}
                  aria-label="Close search"
                >
                  <X size={17} />
                </button>
              </div>
              <div className="mobile-search-results">
                {navItems
                  .filter((n) =>
                    n.label.toLowerCase().includes(query.toLowerCase()),
                  )
                  .slice(0, 5)
                  .map((n) => (
                    <button
                      key={n.id}
                      onClick={() => {
                        go(n.id);
                        setMobileSearchOpen(false);
                        setQuery("");
                      }}
                    >
                      <n.icon size={16} />
                      {n.label}
                      <span>Open</span>
                    </button>
                  ))}
                {people
                  .filter(
                    (p) =>
                      `${p.name} ${p.soldierId}`
                        .toLowerCase()
                        .includes(query.toLowerCase()) && query.trim(),
                  )
                  .slice(0, 4)
                  .map((p) => (
                    <button
                      key={p.soldierId}
                      onClick={() => {
                        go("personnel");
                        setSelectedPerson(p);
                        setMobileSearchOpen(false);
                        setQuery("");
                      }}
                    >
                      <UserRound size={16} />
                      {p.name}
                      <span>{p.soldierId}</span>
                    </button>
                  ))}
                {query.trim() &&
                  !navItems.some((n) =>
                    n.label.toLowerCase().includes(query.toLowerCase()),
                  ) &&
                  !people.some((p) =>
                    `${p.name} ${p.soldierId}`
                      .toLowerCase()
                      .includes(query.toLowerCase()),
                  ) && <p>No matching pages or personnel.</p>}
              </div>
            </div>
          )}
        </header>
        <header className="topbar">
          <div className="topbar-left">
            <div className="breadcrumb">
              KAVACH <span>/</span> <b>{pageTitle}</b>
            </div>
          </div>
        </header>
        <main className="content">
          {page === "overview" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">
                    COMMAND OVERVIEW <span>•</span> THURSDAY, 26 NOVEMBER 2026
                  </div>
                  <h1>Good morning, Operations</h1>
                  <p>
                    Here’s the current personnel wellness picture across your
                    units.
                  </p>
                </div>
                <div className="heading-actions">
                  <Badge
                    tone={backendStatus === "connected" ? "success" : "demo"}
                  >
                    {backendStatus === "connected"
                      ? "DATABASE CONNECTED"
                      : backendStatus === "checking"
                        ? "CONNECTING"
                        : "DEMO DATA"}
                  </Badge>
                  <button className="btn secondary" onClick={exportCsv}>
                    <Download size={16} /> Export report
                  </button>
                </div>
              </div>
              <div className="notice">
                <CircleHelp size={17} />
                <span>
                  <b>
                    {backendStatus === "connected"
                      ? "Firebase connected:"
                      : "Prototype environment:"}
                  </b>{" "}
                  {backendStatus === "connected"
                    ? `${liveDevices.length} ESP32 device record(s) detected. Device readings below are fetched from the connected Firebase database.`
                    : "Live database is not connected. The displayed roster and readings are illustrative demo values, not live sensor measurements or medical diagnoses."}
                </span>
                <button
                  onClick={() =>
                    setNotice("Firebase device data is being loaded.")
                  }
                >
                  <X size={15} />
                </button>
              </div>
              <div className="section-row">
                <div>
                  <h2>Health at a glance</h2>
                  <p>Latest readings received from Firebase devices</p>
                </div>
                <div className="feed-control">
                  <span className="feed-live">
                    <i /> FIREBASE AUTO-REFRESH
                  </span>
                </div>
              </div>
              <div className="metrics-grid">
                <Metric
                  label="Devices detected"
                  value={people.length}
                  unit=""
                  icon={Users}
                  tone="blue"
                  delta="Roster"
                  caption="Firebase ESP32 devices"
                />
                <Metric
                  label="Devices with readings"
                  value={normal}
                  unit=""
                  icon={ShieldCheck}
                  tone="green"
                  delta="Data received"
                  caption="At least one sensor value"
                />
                <Metric
                  label="Missing sensor data"
                  value={review}
                  unit=""
                  icon={AlertTriangle}
                  tone="amber"
                  delta="Attention"
                  caption="No valid readings received"
                />
                <Metric
                  label="Panic alerts"
                  value={critical}
                  unit=""
                  icon={Siren}
                  tone="red"
                  delta="Priority"
                  caption="Device panic flag only"
                />
              </div>
              <div className="overview-grid">
                <section className="panel chart-panel">
                  <PanelTitle
                    title="Vital signs trend"
                    sub="Sensor history retrieved from Firebase"
                    action={<Badge tone="info">FIREBASE HISTORY</Badge>}
                  />
                  <div className="chart-legend">
                    <span>
                      <i className="legend-blue" />
                      Heart rate (BPM)
                    </span>
                    <span>
                      <i className="legend-green" />
                      SpO₂ (%)
                    </span>
                  </div>
                  <div className="large-chart">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={history}>
                        <CartesianGrid
                          strokeDasharray="3 5"
                          vertical={false}
                          stroke="#25374d"
                        />
                        <XAxis
                          dataKey="time"
                          tick={{ fill: "#8193a9", fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          yAxisId="left"
                          domain={[50, 140]}
                          tick={{ fill: "#8193a9", fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                          width={30}
                        />
                        <YAxis
                          yAxisId="right"
                          orientation="right"
                          domain={[90, 100]}
                          tick={{ fill: "#8193a9", fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                          width={28}
                        />
                        <Tooltip
                          contentStyle={{
                            background: "#101d2e",
                            border: "1px solid #2b4058",
                            borderRadius: 10,
                            color: "#edf4fb",
                          }}
                        />
                        <Line
                          yAxisId="left"
                          type="monotone"
                          dataKey="heartRate"
                          name="Heart rate"
                          stroke="#70b7ff"
                          strokeWidth={2.5}
                          dot={false}
                        />
                        <Line
                          yAxisId="right"
                          type="monotone"
                          dataKey="spo2"
                          name="SpO₂"
                          stroke="#45d6a0"
                          strokeWidth={2.5}
                          dot={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="chart-foot">
                    <span>
                      <Clock3 size={13} /> Updated {timeNow()}
                    </span>
                    <span>Firebase records only</span>
                  </div>
                </section>
                <section className="panel readiness-panel">
                  <PanelTitle
                    title="Personnel readiness"
                    sub="Status distribution from connected ESP32 devices"
                  />
                  <div className="readiness-total">
                    <strong>{people.length}</strong>
                    <span>Personnel in view</span>
                  </div>
                  <div className="readiness-bar">
                    <i
                      style={{
                        width: `${(normal / Math.max(people.length, 1)) * 100}%`,
                      }}
                    />
                    <i
                      style={{
                        width: `${(review / Math.max(people.length, 1)) * 100}%`,
                      }}
                    />
                    <i
                      style={{
                        width: `${(critical / Math.max(people.length, 1)) * 100}%`,
                      }}
                    />
                  </div>
                  <div className="readiness-legend">
                    <div>
                      <i className="green-dot" />
                      <span>Live data</span>
                      <b>{normal}</b>
                    </div>
                    <div>
                      <i className="amber-dot" />
                      <span>No data</span>
                      <b>{review}</b>
                    </div>
                    <div>
                      <i className="red-dot" />
                      <span>Panic alert</span>
                      <b>{critical}</b>
                    </div>
                  </div>
                  <div className="readiness-note">
                    <Shield size={16} />
                    <span>
                      These are interface demo categories, not clinical
                      assessments.
                    </span>
                  </div>
                </section>
              </div>
              <div className="lower-grid">
                <section className="panel">
                  <PanelTitle
                    title="Personnel snapshot"
                    sub="A quick look at recent individual readings"
                    action={
                      <button
                        className="link-button"
                        onClick={() => go("personnel")}
                      >
                        View all personnel →
                      </button>
                    }
                  />
                  <PersonnelTable
                    people={people.slice(0, 4)}
                    onSelect={setSelectedPerson}
                  />
                </section>
                <section className="panel alerts-preview">
                  <PanelTitle
                    title="Priority events"
                    sub="Items requiring an operator review"
                    action={
                      <button
                        className="link-button"
                        onClick={() => go("alerts")}
                      >
                        All events →
                      </button>
                    }
                  />
                  {alerts
                    .filter((a) => !a.ack)
                    .slice(0, 3)
                    .map((a) => (
                      <AlertRow key={a.id} alert={a} onAck={ackAlert} />
                    ))}
                  {!openAlerts.length && (
                    <EmptyNote>No unacknowledged demo events.</EmptyNote>
                  )}
                </section>
              </div>
            </>
          )}
          {page === "personnel" && (
            <>
              <PageHeading
                eyebrow="COMMAND / ROSTER"
                title="Personnel management"
                sub="Review profiles, assignments and individual wellness snapshots."
                actions={
                  <button
                    className="btn primary"
                    onClick={() => setShowAdd(true)}
                  >
                    <Plus size={16} /> Add personnel
                  </button>
                }
              />
              <div className="toolbar">
                <label className="search-field">
                  <Search size={16} />
                  <input
                    placeholder="Search by name, ID or unit..."
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <label className="filter-field">
                  <SlidersHorizontal size={15} />
                  <select
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                  >
                    <option>All</option>
                    <option>Live data</option>
                    <option>No data</option>
                    <option>Panic alert</option>
                  </select>
                </label>
                <span className="result-count">
                  {visiblePeople.length} personnel
                </span>
              </div>
              <div className="personnel-grid">
                {visiblePeople.map((p) => (
                  <PersonCard
                    key={p.soldierId}
                    person={p}
                    onClick={() => setSelectedPerson(p)}
                  />
                ))}
                {!visiblePeople.length && (
                  <EmptyNote>No personnel match your search.</EmptyNote>
                )}
              </div>
            </>
          )}
          {page === "monitoring" && (
            <>
              <PageHeading
                eyebrow="MONITORING / LIVE VITALS"
                title="Health monitoring"
                sub="Explore current vital signs and recorded sensor trends from Firebase."
                actions={<Badge tone="success">Firebase readings</Badge>}
              />
              <div className="notice">
                <Activity size={17} />
                <span>
                  All plotted values are simulated for interface testing. Do not
                  use this prototype for medical decisions or operational safety
                  decisions.
                </span>
              </div>
              <div className="metrics-grid">
                <Metric
                  label="Average heart rate"
                  value={
                    avg("heartRate") === null
                      ? "—"
                      : Math.round(avg("heartRate"))
                  }
                  unit="BPM"
                  icon={HeartPulse}
                  tone="red"
                  delta="Group average"
                  caption="Available Firebase samples"
                />
                <Metric
                  label="Average SpO₂"
                  value={showValue(avg("spo2"), 1)}
                  unit="%"
                  icon={Droplets}
                  tone="blue"
                  delta="Group average"
                  caption="Available Firebase samples"
                />
                <Metric
                  label="Average temperature"
                  value={showValue(avg("temperature"), 1)}
                  unit="°C"
                  icon={Thermometer}
                  tone="amber"
                  delta="Group average"
                  caption="Available Firebase samples"
                />
                <Metric
                  label="Movement states"
                  value={new Set(people.map((p) => p.movement)).size}
                  unit=""
                  icon={Footprints}
                  tone="green"
                  delta="Activity types"
                  caption="Across demo roster"
                />
              </div>
              <div className="panel monitoring-chart">
                <PanelTitle
                  title="Heart rate and oxygen trend"
                  sub="Recorded sensor samples from Firebase"
                />
                <div className="large-chart tall">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={history}>
                      <defs>
                        <linearGradient id="hrFill" x1="0" y1="0" x2="0" y2="1">
                          <stop
                            offset="0%"
                            stopColor="#70b7ff"
                            stopOpacity={0.25}
                          />
                          <stop
                            offset="95%"
                            stopColor="#70b7ff"
                            stopOpacity={0}
                          />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        strokeDasharray="3 5"
                        vertical={false}
                        stroke="#25374d"
                      />
                      <XAxis
                        dataKey="time"
                        tick={{ fill: "#8193a9", fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        domain={[50, 145]}
                        tick={{ fill: "#8193a9", fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          background: "#101d2e",
                          border: "1px solid #2b4058",
                          borderRadius: 10,
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="heartRate"
                        name="Heart rate BPM"
                        stroke="#70b7ff"
                        fill="url(#hrFill)"
                        strokeWidth={2.5}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <section className="panel">
                <PanelTitle
                  title="Individual readings"
                  sub="Select a device to inspect its latest Firebase snapshot"
                />
                <PersonnelTable people={people} onSelect={setSelectedPerson} />
              </section>
            </>
          )}
          {page === "locations" && (
            <LocationPage people={people} onSelect={setSelectedPerson} />
          )}
          {page === "alerts" && (
            <>
              <PageHeading
                eyebrow="MONITORING / EVENT CENTRE"
                title="Alerts & events"
                sub="Review sample events and record operator acknowledgement."
                actions={
                  <Badge tone="warning">
                    {openAlerts.length} awaiting review
                  </Badge>
                }
              />
              <div className="notice">
                <AlertTriangle size={17} />
                <span>
                  Events below are generated from demonstration data and
                  illustrative rules. They are not validated medical alerts.
                </span>
              </div>
              <div className="alert-summary">
                <div>
                  <span>All events</span>
                  <b>{alerts.length}</b>
                </div>
                <div>
                  <span>Awaiting review</span>
                  <b>{openAlerts.length}</b>
                </div>
                <div>
                  <span>Acknowledged</span>
                  <b>{alerts.length - openAlerts.length}</b>
                </div>
              </div>
              <div className="toolbar">
                <div className="filter-pills">
                  {["All", "Critical", "Warning", "Info"].map((f) => (
                    <button
                      className={alertFilter === f ? "selected" : ""}
                      onClick={() => setAlertFilter(f)}
                      key={f}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                <span className="result-count">Most recent first</span>
              </div>
              <section className="panel event-list">
                {alerts
                  .filter(
                    (a) => alertFilter === "All" || a.level === alertFilter,
                  )
                  .map((a) => (
                    <AlertRow key={a.id} alert={a} onAck={ackAlert} detailed />
                  ))}
                {!alerts.length && <EmptyNote>No events to display.</EmptyNote>}
              </section>
            </>
          )}

          {page === "intelligence" && (
            <>
              <PageHeading
                eyebrow="MONITORING / ANALYTICS"
                title="ML intelligence"
                sub="Live anomaly detection from KAVACH sensor readings."
                actions={
                  <Badge
                    tone={mlStatus === "connected" ? "success" : "warning"}
                  >
                    {mlStatus === "connected"
                      ? "MODEL CONNECTED"
                      : "MODEL OFFLINE"}
                  </Badge>
                }
              />

              <div className="notice">
                <BrainCircuit size={17} />
                <span>
                  Experimental Isolation Forest anomaly detection. Abnormal
                  results indicate deviations from the training baseline, not
                  medical diagnoses.
                </span>
              </div>

              {(() => {
                const normal = mlPredictions.filter(
                  (p) => p.prediction === "Normal",
                ).length;

                const abnormal = mlPredictions.filter(
                  (p) => p.prediction === "Abnormal",
                ).length;

                const unreliable = mlPredictions.filter(
                  (p) => p.prediction === "Sensor Data Unreliable",
                ).length;

                const latest = mlPredictions[0];

                const today = new Date().toDateString();

                const todayCount = mlPredictions.filter((p) => {
                  const date = new Date(p.timestamp);
                  return !isNaN(date) && date.toDateString() === today;
                }).length;

                return (
                  <>
                    <div className="intelligence-hero">
                      <div className="brain-mark">
                        <BrainCircuit size={30} />
                      </div>
                      <div>
                        <span className="eyebrow">KAVACH ANALYTICS LAYER</span>
                        <h2>Live sensor anomaly detection</h2>
                        <p>
                          Predictions are retrieved from Firebase through your
                          Express backend.
                        </p>
                      </div>
                      <Badge tone="success">Isolation Forest</Badge>
                    </div>

                    <div className="metrics-grid">
                      <Metric
                        label="Total predictions"
                        value={mlPredictions.length}
                        icon={Activity}
                        tone="blue"
                        delta="Firebase records"
                        caption="Latest 100 records"
                      />
                      <Metric
                        label="Normal"
                        value={normal}
                        icon={CheckCircle2}
                        tone="green"
                        delta="Baseline match"
                        caption="Normal predictions"
                      />
                      <Metric
                        label="Abnormal"
                        value={abnormal}
                        icon={AlertTriangle}
                        tone="amber"
                        delta="Baseline deviation"
                        caption="Anomaly predictions"
                      />
                      <Metric
                        label="Last prediction"
                        value={
                          latest?.timestamp
                            ? new Date(latest.timestamp).toLocaleTimeString()
                            : "—"
                        }
                        icon={Clock3}
                        tone="red"
                        delta={latest?.prediction || "No records"}
                        caption="Latest inference"
                      />
                    </div>

                    <div className="overview-grid">
                      <section className="panel">
                        <PanelTitle
                          title="Prediction summary"
                          sub={`Predictions today: ${todayCount}`}
                        />

                        <div className="workflow">
                          <div className="workflow-step">
                            <b>✓</b>
                            <div>
                              <strong>Normal</strong>
                              <p>{normal} normal predictions</p>
                            </div>
                            <Badge tone="success">{normal}</Badge>
                          </div>

                          <div className="workflow-step">
                            <b>!</b>
                            <div>
                              <strong>Abnormal</strong>
                              <p>{abnormal} baseline deviations</p>
                            </div>
                            <Badge tone="warning">{abnormal}</Badge>
                          </div>

                          <div className="workflow-step">
                            <b>?</b>
                            <div>
                              <strong>Sensor Data Unreliable</strong>
                              <p>{unreliable} invalid or incomplete readings</p>
                            </div>
                            <Badge tone="neutral">{unreliable}</Badge>
                          </div>
                        </div>
                      </section>

                      <section className="panel">
                        <PanelTitle
                          title="Latest ML prediction"
                          sub="Most recent Firebase record"
                        />

                        {latest ? (
                          <>
                            <h2>{latest.prediction || "Unknown"}</h2>
                            <p>Heart rate: {latest.heartRate ?? "—"} BPM</p>
                            <p>SpO₂: {latest.spo2 ?? "—"}%</p>
                            <p>Timestamp: {latest.timestamp || "—"}</p>
                          </>
                        ) : (
                          <EmptyNote>No ML predictions available.</EmptyNote>
                        )}
                      </section>
                    </div>

                    <section className="panel">
                      <PanelTitle
                        title="ML prediction history"
                        sub="Latest Firebase prediction records"
                      />

                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Timestamp</th>
                              <th>Heart rate</th>
                              <th>SpO₂</th>
                              <th>Prediction</th>
                              <th>Code</th>
                            </tr>
                          </thead>
                          <tbody>
                            {mlPredictions.map((p) => (
                              <tr key={p.id}>
                                <td>{p.timestamp || "—"}</td>
                                <td>{p.heartRate ?? "—"} BPM</td>
                                <td>{p.spo2 ?? "—"}%</td>
                                <td>
                                  <Badge
                                    tone={
                                      p.prediction === "Normal"
                                        ? "success"
                                        : p.prediction === "Abnormal"
                                          ? "warning"
                                          : "neutral"
                                    }
                                  >
                                    {p.prediction || "Unknown"}
                                  </Badge>
                                </td>
                                <td>{p.prediction_code ?? "—"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  </>
                );
              })()}
            </>
          )}

          {page === "devices" && (
            <>
              <PageHeading
                eyebrow="SYSTEM / HARDWARE"
                title="Device management"
                sub="View device inventory and simulated connection states."
                actions={<Badge tone="demo">DEMO INVENTORY</Badge>}
              />
              <div className="notice">
                <Radio size={17} />
                <span>
                  Device connection states are placeholders. No ESP32 hardware
                  is currently connected to this website.
                </span>
              </div>
              <div className="metrics-grid">
                <Metric
                  label="Registered devices"
                  value={people.length}
                  unit=""
                  icon={Cpu}
                  tone="blue"
                  delta="Roster links"
                  caption="Demo inventory"
                />
                <Metric
                  label="Simulated online"
                  value={people.filter((p) => p.device !== "Not paired").length}
                  unit=""
                  icon={Wifi}
                  tone="green"
                  delta="Demo only"
                  caption="Not hardware verified"
                />
                <Metric
                  label="Not paired"
                  value={people.filter((p) => p.device === "Not paired").length}
                  unit=""
                  icon={WifiOff}
                  tone="amber"
                  delta="Pending"
                  caption="No device assigned"
                />
                <Metric
                  label="Last sync"
                  value={backendStatus === "connected" ? "Live" : "—"}
                  unit=""
                  icon={RefreshCw}
                  tone="blue"
                  delta="API refresh"
                  caption="Five-second snapshot polling"
                />
              </div>
              <section className="panel">
                <PanelTitle
                  title="Device inventory"
                  sub="Associated device labels from the demo roster"
                />
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>DEVICE ID</th>
                        <th>ASSIGNED PERSONNEL</th>
                        <th>UNIT</th>
                        <th>CONNECTION</th>
                        <th>LAST SIGNAL</th>
                        <th>ACTION</th>
                      </tr>
                    </thead>
                    <tbody>
                      {people.map((p) => (
                        <tr key={p.soldierId}>
                          <td className="strong-cell">{p.device}</td>
                          <td>
                            {p.name}
                            <small>{p.soldierId}</small>
                          </td>
                          <td>{p.unit}</td>
                          <td>
                            <Badge
                              tone={
                                p.device === "Not paired" ? "warning" : "demo"
                              }
                            >
                              {p.device === "Not paired"
                                ? "Not paired"
                                : "Demo status"}
                            </Badge>
                          </td>
                          <td>{p.lastSeen}</td>
                          <td>
                            <button
                              className="link-button"
                              onClick={() => setSelectedPerson(p)}
                            >
                              View person
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
          {page === "reports" && (
            <>
              <PageHeading
                eyebrow="SYSTEM / REPORTING"
                title="Reports & exports"
                sub="Prepare a local summary from the current demonstration roster."
                actions={
                  <button className="btn primary" onClick={exportCsv}>
                    <Download size={16} /> Download CSV
                  </button>
                }
              />
              <div className="notice">
                <FileBarChart2 size={17} />
                <span>
                  Exports contain only the sample data currently loaded in this
                  browser session. They are not official personnel or medical
                  records.
                </span>
              </div>
              <div className="report-grid">
                <div className="report-card">
                  <div className="report-icon blue">
                    <Users size={20} />
                  </div>
                  <h3>Personnel roster</h3>
                  <p>
                    Names, unit assignments, sample vital readings and demo
                    status labels.
                  </p>
                  <button className="btn secondary" onClick={exportCsv}>
                    <Download size={15} /> Export CSV
                  </button>
                </div>
                <div className="report-card">
                  <div className="report-icon green">
                    <Activity size={20} />
                  </div>
                  <h3>Health summary</h3>
                  <p>
                    Group averages and status counts based on current sample
                    readings.
                  </p>
                  <button
                    className="btn secondary"
                    onClick={() => {
                      setPage("overview");
                      setNotice(
                        "Health summary is available on the Overview page.",
                      );
                    }}
                  >
                    View summary
                  </button>
                </div>
                <div className="report-card">
                  <div className="report-icon amber">
                    <Bell size={20} />
                  </div>
                  <h3>Event register</h3>
                  <p>
                    Sample events, severity labels and acknowledgement state.
                  </p>
                  <button
                    className="btn secondary"
                    onClick={() => {
                      const rows = [
                        [
                          "Event ID",
                          "Soldier ID",
                          "Name",
                          "Type",
                          "Level",
                          "Time",
                          "Acknowledged",
                        ],
                        ...alerts.map((a) => [
                          a.id,
                          a.soldierId,
                          a.name,
                          a.type,
                          a.level,
                          a.time,
                          a.ack ? "Yes" : "No",
                        ]),
                      ];
                      const csv = rows
                        .map((r) =>
                          r
                            .map((v) => `"${String(v).replaceAll('"', '""')}"`)
                            .join(","),
                        )
                        .join("\n");
                      const u = URL.createObjectURL(
                        new Blob([csv], { type: "text/csv" }),
                      );
                      const a = document.createElement("a");
                      a.href = u;
                      a.download = "kavach-demo-events.csv";
                      a.click();
                      URL.revokeObjectURL(u);
                    }}
                  >
                    <Download size={15} /> Export events
                  </button>
                </div>
              </div>
              <section className="panel report-summary">
                <PanelTitle
                  title="Current report summary"
                  sub="Calculated from connected Firebase device records"
                />
                <div className="report-stats">
                  <div>
                    <span>Total personnel</span>
                    <b>{people.length}</b>
                  </div>
                  <div>
                    <span>Average heart rate</span>
                    <b>
                      {avg("heartRate") === null
                        ? "—"
                        : Math.round(avg("heartRate"))}{" "}
                      <small>BPM</small>
                    </b>
                  </div>
                  <div>
                    <span>Average SpO₂</span>
                    <b>
                      {showValue(avg("spo2"), 1)} <small>%</small>
                    </b>
                  </div>
                  <div>
                    <span>Unacknowledged events</span>
                    <b>{openAlerts.length}</b>
                  </div>
                </div>
              </section>
            </>
          )}
          {page === "settings" && (
            <>
              <PageHeading
                eyebrow="SYSTEM / PREFERENCES"
                title="Settings"
                sub="Manage local interface preferences for this prototype."
              />
              <div className="settings-layout">
                <section className="panel">
                  <PanelTitle
                    title="Display preferences"
                    sub="These settings apply only in this browser session."
                  />
                  <SettingRow
                    title="Desktop notifications"
                    desc="Show notification affordances in the interface."
                    value={settings.notifications}
                    onChange={(v) =>
                      setSettings((s) => ({ ...s, notifications: v }))
                    }
                  />
                  <SettingRow
                    title="Compact layout"
                    desc="Reduce spacing in cards and tables."
                    value={settings.compact}
                    onChange={(v) => setSettings((s) => ({ ...s, compact: v }))}
                  />
                  <SettingRow
                    title="Low-motion display"
                    desc="Preference placeholder for future animation controls."
                    value={settings.lowPower}
                    onChange={(v) =>
                      setSettings((s) => ({ ...s, lowPower: v }))
                    }
                  />
                </section>
                <section className="panel">
                  <PanelTitle
                    title="Project information"
                    sub="Current prototype configuration"
                  />
                  <InfoRow label="Project" value="Kavach 2.0" />
                  <InfoRow label="Interface" value="React + Vite" />
                  <InfoRow label="Data mode" value="Local demo data" />
                  <InfoRow label="Firebase" value="Integration postponed" />
                  <InfoRow label="ML service" value="Not connected" />
                  <InfoRow label="Hardware" value="Not connected" />
                </section>
              </div>
            </>
          )}
          <footer className="app-footer">
            <b>KAVACH 2.0</b>
            <span>Military + Medical Hybrid Interface</span>
            <span>
              <ShieldCheck size={13} /> Prototype · Demo data only
            </span>
          </footer>
        </main>
      </div>
      {selectedPerson && (
        <PersonDrawer
          person={selectedPerson}
          onClose={() => setSelectedPerson(null)}
        />
      )}
      {showAdd && (
        <div className="modal-backdrop" onClick={() => setShowAdd(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h3>Add personnel</h3>
                <p>Create a local demo roster entry.</p>
              </div>
              <button className="icon-button" onClick={() => setShowAdd(false)}>
                <X size={18} />
              </button>
            </div>
            <label className="form-label">
              Full name
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Aman Rawat"
              />
            </label>
            <label className="form-label">
              Personnel ID
              <input
                value={newId}
                onChange={(e) => setNewId(e.target.value)}
                placeholder="e.g. KVC-071"
              />
            </label>
            <label className="form-label">
              Unit
              <select
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
              >
                <option>Alpha Company</option>
                <option>Bravo Company</option>
                <option>Charlie Company</option>
                <option>Delta Company</option>
              </select>
            </label>
            <div className="modal-actions">
              <button
                className="btn secondary"
                onClick={() => setShowAdd(false)}
              >
                Cancel
              </button>
              <button
                className="btn primary"
                onClick={addPerson}
                disabled={!newName.trim() || !newId.trim()}
              >
                Add to demo roster
              </button>
            </div>
          </div>
        </div>
      )}
      {notice && (
        <div className="toast" role="status">
          <CheckCircle2 size={15} />
          {notice}
          <button onClick={() => setNotice("")}>
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
function MapResizeHandler() {
  const map = useMap();
  useEffect(() => {
    const invalidate = () => map.invalidateSize({ pan: false });
    const frame = window.requestAnimationFrame(invalidate);
    const container = map.getContainer();
    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(invalidate)
        : null;
    if (observer) observer.observe(container);
    window.addEventListener("resize", invalidate);
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", invalidate);
    };
  }, [map]);
  return null;
}

function RecenterMap({ position }) {
  const map = useMap();
  useEffect(() => {
    map.invalidateSize({ pan: false });
    if (position) map.flyTo(position, 15, { duration: 1.2 });
  }, [map, position]);
  return null;
}
function currentLocationIcon() {
  const html = `<div class="my-location-pin" aria-label="Your current location"><span class="my-location-pin-dot"></span></div>`;
  return L.divIcon({
    className: "my-location-leaflet-icon",
    html,
    iconSize: [30, 42],
    iconAnchor: [15, 40],
    popupAnchor: [0, -38],
  });
}
function LocationPage() {
  const [mapType, setMapType] = useState("street");
  const [position, setPosition] = useState(null);
  const [locationState, setLocationState] = useState("idle");
  const [locationMessage, setLocationMessage] = useState(
    "Press “Locate me” and allow location access to show your current position.",
  );
  const locateMe = () => {
    if (!navigator.geolocation) {
      setLocationState("error");
      setLocationMessage("Your browser does not support location access.");
      return;
    }
    setLocationState("loading");
    setLocationMessage("Finding your current location…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const next = [coords.latitude, coords.longitude];
        setPosition(next);
        setLocationState("success");
        setLocationMessage(
          `Your location found · Accuracy approximately ${Math.round(coords.accuracy)} metres`,
        );
      },
      (error) => {
        setLocationState("error");
        const messages = {
          1: "Location permission was denied. Allow location access in your browser settings and try again.",
          2: "Your current location is unavailable. Check device location services and try again.",
          3: "Location request timed out. Please try again.",
        };
        setLocationMessage(
          messages[error.code] ||
            "Could not get your location. Please try again.",
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };
  const tileConfig =
    mapType === "terrain"
      ? {
          url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
          attribution:
            "Map data: © OpenStreetMap contributors, SRTM | Map style: © OpenTopoMap",
        }
      : {
          url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
          attribution: "© OpenStreetMap contributors",
        };
  return (
    <>
      <PageHeading
        eyebrow="MONITORING / FIELD LOCATION"
        title="My current location"
        sub="A private, device-based location view · no personnel markers"
        actions={<Badge tone="success">PERSONAL LOCATION</Badge>}
      />
      <div className="notice">
        <MapPinIcon size={17} />
        <span>
          Only your current device location will appear on this map. No soldier
          markers, status circles, or sample GPS positions are displayed. Your
          browser will ask permission before sharing your location.
        </span>
      </div>
      <section className="panel field-map-panel google-field-panel osm-field-panel location-only-panel">
        <div className="field-map-toolbar">
          <div>
            <h3>Your location – OpenStreetMap</h3>
            <p>Use the button to find and display your current position.</p>
          </div>
          <div className="field-map-controls">
            <div className="field-filter map-type-switch">
              <button
                className={mapType === "street" ? "selected" : ""}
                onClick={() => setMapType("street")}
              >
                Street
              </button>
              <button
                className={mapType === "terrain" ? "selected" : ""}
                onClick={() => setMapType("terrain")}
              >
                Terrain
              </button>
            </div>
            <button
              className="locate-me-button"
              onClick={locateMe}
              disabled={locationState === "loading"}
            >
              <MapPinIcon size={15} />
              {locationState === "loading" ? "Locating…" : "Locate me"}
            </button>
          </div>
        </div>
        <div className="osm-map-canvas location-only-canvas">
          <MapContainer
            center={[30.3165, 78.0322]}
            zoom={12}
            scrollWheelZoom={true}
            zoomControl={true}
            className="kavach-leaflet-map"
          >
            <TileLayer
              key={mapType}
              attribution={tileConfig.attribution}
              url={tileConfig.url}
            />
            <MapResizeHandler />
            <RecenterMap position={position} />
            {position && (
              <Marker position={position} icon={currentLocationIcon()}>
                <Popup>
                  <div className="osm-info-window">
                    <strong>Your current location</strong>
                    <span>Detected by this device's browser</span>
                    <span>
                      {position[0].toFixed(6)}, {position[1].toFixed(6)}
                    </span>
                  </div>
                </Popup>
              </Marker>
            )}
          </MapContainer>
          {!position && (
            <div className="location-map-hint">
              <MapPinIcon size={24} />
              <b>Your location will appear here</b>
              <span>
                Click “Locate me” and allow browser location permission.
              </span>
            </div>
          )}
        </div>
        <div className="location-status-row">
          <span className={`location-status-dot ${locationState}`}></span>
          <span>{locationMessage}</span>
          {position && (
            <button className="link-button" onClick={locateMe}>
              Refresh location
            </button>
          )}
        </div>
        <div className="google-map-footer">
          <span>
            <i className="healthy" />{" "}
            {position ? "1 current-device location" : "No location marker yet"}
          </span>
          <span>© OpenStreetMap contributors</span>
        </div>
      </section>
    </>
  );
}

function PageHeading({ eyebrow, title, sub, actions }) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      {actions && <div className="heading-actions">{actions}</div>}
    </div>
  );
}
function PersonnelTable({ people, onSelect }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>PERSONNEL</th>
            <th>HEART RATE</th>
            <th>SpO₂</th>
            <th>TEMP.</th>
            <th>ACTIVITY</th>
            <th>STATUS</th>
          </tr>
        </thead>
        <tbody>
          {people.map((p) => (
            <tr
              key={p.soldierId}
              onClick={() => onSelect(p)}
              className="click-row"
            >
              <td>
                <span className="table-person">
                  <span className="mini-avatar">
                    <UserRound size={14} />
                  </span>
                  <span>
                    <b>{p.name}</b>
                    <small>
                      {p.soldierId} · {p.unit}
                    </small>
                  </span>
                </span>
              </td>
              <td>
                {showValue(p.heartRate)} <small>BPM</small>
              </td>
              <td>
                {showValue(p.spo2)}
                {p.spo2 == null ? "" : "%"}
              </td>
              <td>
                {showValue(p.temperature, 1)}
                {p.temperature == null ? "" : "°C"}
              </td>
              <td>{p.movement}</td>
              <td>
                <Badge
                  tone={
                    p.status === "Panic alert"
                      ? "danger"
                      : p.status === "No data"
                        ? "warning"
                        : "success"
                  }
                >
                  {p.status}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function PersonCard({ person: p, onClick }) {
  return (
    <button className="person-card" onClick={onClick}>
      <div className="person-card-head">
        <span className="person-avatar">
          <UserRound size={20} />
        </span>
        <span className="person-card-name">
          <b>{p.name}</b>
          <small>
            {p.rank} · {p.soldierId}
          </small>
        </span>
        <Badge
          tone={
            p.status === "Panic alert"
              ? "danger"
              : p.status === "No data"
                ? "warning"
                : "success"
          }
        >
          {p.status}
        </Badge>
      </div>
      <div className="person-unit">
        <span>{p.unit}</span>
        <span>{p.assignment}</span>
      </div>
      <div className="person-vitals">
        <div>
          <HeartPulse size={14} />
          <small>HEART RATE</small>
          <b>
            {p.heartRate}
            <em>BPM</em>
          </b>
        </div>
        <div>
          <Droplets size={14} />
          <small>SpO₂</small>
          <b>
            {p.spo2}
            <em>%</em>
          </b>
        </div>
        <div>
          <Thermometer size={14} />
          <small>TEMP.</small>
          <b>
            {showValue(p.temperature, 1)}
            <em>°C</em>
          </b>
        </div>
      </div>
      <div className="person-card-foot">
        <span>
          <Footprints size={13} />
          {p.movement}
        </span>
        <span>
          <Radio size={13} />
          {p.device}
        </span>
        <span>
          Details <ChevronDown size={13} />
        </span>
      </div>
    </button>
  );
}
function AlertRow({ alert: a, onAck, detailed = false }) {
  return (
    <div className={`alert-row ${a.ack ? "acknowledged" : ""}`}>
      <div className={`alert-symbol ${a.level.toLowerCase()}`}>
        <AlertTriangle size={17} />
      </div>
      <div className="alert-main">
        <div className="alert-title">
          <b>{a.type}</b>
          <Badge
            tone={
              a.level === "Critical"
                ? "danger"
                : a.level === "Warning"
                  ? "warning"
                  : "info"
            }
          >
            {a.level}
          </Badge>
          {a.ack && <Badge tone="success">Acknowledged</Badge>}
        </div>
        <p>
          <b>{a.name}</b> · {a.soldierId} {detailed && <> — {a.detail}</>}
        </p>
        <small>
          <Clock3 size={12} />
          {a.time} · Demo event
        </small>
      </div>
      {!a.ack && (
        <button className="btn secondary small" onClick={() => onAck(a.id)}>
          <Check size={14} /> Acknowledge
        </button>
      )}
    </div>
  );
}
function PersonDrawer({ person: p, onClose }) {
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="person-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <div>
            <span className="eyebrow">PERSONNEL PROFILE</span>
            <h2>{p.name}</h2>
            <p>
              {p.rank} · {p.soldierId}
            </p>
          </div>
          <button className="icon-button" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <div className="drawer-status">
          <Badge
            tone={
              p.status === "Panic alert"
                ? "danger"
                : p.status === "No data"
                  ? "warning"
                  : "success"
            }
          >
            {p.status}
          </Badge>
          <span>{p.unit}</span>
        </div>
        <div className="drawer-section">
          <h4>Current sample vitals</h4>
          <div className="drawer-vitals">
            <div>
              <HeartPulse />
              <b>{showValue(p.heartRate)}</b>
              <small>BPM</small>
            </div>
            <div>
              <Droplets />
              <b>{showValue(p.spo2)}</b>
              <small>SpO₂ %</small>
            </div>
            <div>
              <Thermometer />
              <b>{showValue(p.temperature, 1)}</b>
              <small>°C</small>
            </div>
          </div>
        </div>
        <div className="drawer-section">
          <h4>Assignment details</h4>
          <InfoRow label="Age" value={p.age ?? "—"} />
          <InfoRow label="Height" value={p.height ?? "—"} />
          <InfoRow label="Weight" value={p.weight ?? "—"} />
          <InfoRow label="Unit" value={p.unit} />
          <InfoRow label="Assignment" value={p.assignment} />
          <InfoRow label="Movement" value={p.movement} />
          <InfoRow label="Device" value={p.device} />
          <InfoRow label="GPS latitude" value={p.latitude ?? "—"} />
          <InfoRow label="GPS longitude" value={p.longitude ?? "—"} />
          <InfoRow label="Last seen" value={p.lastSeen} />
        </div>
        <div className="drawer-note">
          <CircleHelp size={16} /> This profile contains illustrative demo data.
          It is not a verified personnel record or medical chart.
        </div>
      </aside>
    </div>
  );
}
function SettingRow({ title, desc, value, onChange }) {
  return (
    <div className="setting-row">
      <div>
        <b>{title}</b>
        <p>{desc}</p>
      </div>
      <button
        className={`toggle ${value ? "on" : ""}`}
        onClick={() => onChange(!value)}
        aria-pressed={value}
      >
        <i />
      </button>
    </div>
  );
}
function InfoRow({ label, value }) {
  return (
    <div className="info-row">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}
