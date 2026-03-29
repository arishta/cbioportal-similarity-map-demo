import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import DeckGL from "@deck.gl/react";
import { ScatterplotLayer } from "@deck.gl/layers";
import { COORDINATE_SYSTEM, OrthographicView } from "@deck.gl/core";

const DATA_BASE = import.meta.env.BASE_URL;

const STUDIES = [
  { path: `${DATA_BASE}data/study_brca_umap.json`, label: "study_brca_umap.json" },
  { path: `${DATA_BASE}data/study_lung_umap.json`, label: "study_lung_umap.json" },
];

/** Distinct RGB per cancer type (stable order by type_id). */
const TYPE_PALETTE = [
  [139, 0, 0],
  [204, 85, 0],
  [120, 80, 160],
  [70, 120, 180],
  [140, 90, 60],
  [220, 50, 50],
  [50, 140, 80],
  [78, 205, 196],
  [255, 159, 64],
  [147, 112, 219],
  [253, 121, 168],
  [116, 185, 255],
];

/** Stable key for filtering (prefers cancer-type id from JSON). */
function getTypeId(p) {
  const a = p.attrs ?? {};
  if (a.type_id != null) return String(a.type_id);
  if (a.cluster_id != null) return String(a.cluster_id);
  if (a.cluster != null) return String(a.cluster);
  return "?";
}

/** Display label: cancer type (or legacy cluster name). */
function getCancerTypeLabel(p) {
  const a = p.attrs ?? {};
  if (a.cancer_type != null) return String(a.cancer_type);
  if (a.cluster_name != null) return String(a.cluster_name);
  return `Type ${getTypeId(p)}`;
}

function getSubtypeLabel(p) {
  const s = p.attrs?.subtype;
  return s != null && String(s).length > 0 ? String(s) : "";
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Sorted type ids for stable palette indices. */
function sortedTypeIds(points) {
  const s = new Set();
  for (const p of points) {
    s.add(getTypeId(p));
  }
  return [...s].sort((a, b) => {
    const na = Number(a.replace(/\D/g, "") || NaN);
    const nb = Number(b.replace(/\D/g, "") || NaN);
    if (Number.isFinite(na) && Number.isFinite(nb) && a.startsWith("ct") && b.startsWith("ct")) {
      return na - nb;
    }
    if (Number.isFinite(na) && Number.isFinite(nb) && a.startsWith("c") && b.startsWith("c")) {
      return na - nb;
    }
    return a.localeCompare(b);
  });
}

function typeFillColor(typeId, typeOrder) {
  const key = String(typeId ?? "?");
  let idx = typeOrder.indexOf(key);
  if (idx < 0) idx = 0;
  const rgb = TYPE_PALETTE[idx % TYPE_PALETTE.length];
  return [rgb[0], rgb[1], rgb[2], 230];
}

/** Sidebar rows: one row per cancer type, sorted by count descending. */
function buildCancerTypeSummaries(points) {
  const byId = new Map();
  for (const p of points) {
    const id = getTypeId(p);
    const name = getCancerTypeLabel(p);
    if (!byId.has(id)) {
      byId.set(id, { id, name, count: 0 });
    }
    byId.get(id).count += 1;
    byId.get(id).name = name;
  }
  return [...byId.values()].sort((a, b) => b.count - a.count);
}

function boundsFromPoints(points) {
  if (!points.length) {
    return { minX: -1, maxX: 1, minY: -1, maxY: 1 };
  }
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const pad = Math.max(maxX - minX, maxY - minY, 1e-6) * 0.08;
  return { minX: minX - pad, maxX: maxX + pad, minY: minY - pad, maxY: maxY + pad };
}

function initialOrthoState(width, height, b) {
  const dataW = b.maxX - b.minX;
  const dataH = b.maxY - b.minY;
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const zoom = Math.log2(Math.min(width, height) / Math.max(dataW, dataH, 1e-6));
  return {
    target: [cx, cy, 0],
    zoom: Number.isFinite(zoom) ? zoom : 0,
    minZoom: zoom - 6,
    maxZoom: zoom + 10,
  };
}

export default function App() {
  const [studyPath, setStudyPath] = useState(STUDIES[0].path);
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState(null);
  const [hostPx, setHostPx] = useState({ w: 900, h: 560 });
  const [fitKey, setFitKey] = useState(0);
  const [visibleTypeIds, setVisibleTypeIds] = useState(() => new Set());
  const hostRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setPayload(null);
    fetch(studyPath)
      .then((r) => {
        if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
        return r.json();
      })
      .then((data) => {
        if (!cancelled) setPayload(data);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [studyPath]);

  const typeOrder = useMemo(() => sortedTypeIds(payload?.points ?? []), [payload]);

  useEffect(() => {
    if (!payload?.points?.length) {
      setVisibleTypeIds(new Set());
      return;
    }
    setVisibleTypeIds(new Set(sortedTypeIds(payload.points)));
  }, [payload, studyPath]);

  const cancerTypeSummaries = useMemo(
    () => buildCancerTypeSummaries(payload?.points ?? []),
    [payload]
  );

  const filteredPoints = useMemo(() => {
    if (!payload?.points?.length) return [];
    if (visibleTypeIds.size === 0) return [];
    return payload.points.filter((p) => visibleTypeIds.has(getTypeId(p)));
  }, [payload, visibleTypeIds]);

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el || !payload?.points?.length) return undefined;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setHostPx({
        w: Math.max(200, Math.floor(r.width)),
        h: Math.max(200, Math.floor(r.height)),
      });
    };
    measure();
    setFitKey((k) => k + 1);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [payload, studyPath]);

  const b = useMemo(() => boundsFromPoints(payload?.points ?? []), [payload]);
  const viewState = useMemo(
    () => initialOrthoState(hostPx.w, hostPx.h, b),
    [hostPx.w, hostPx.h, b.minX, b.maxX, b.minY, b.maxY]
  );

  const layers = useMemo(() => {
    if (!filteredPoints.length) return [];
    const order = typeOrder;
    return [
      new ScatterplotLayer({
        id: "points",
        data: filteredPoints,
        coordinateSystem: COORDINATE_SYSTEM.CARTESIAN,
        pickable: true,
        radiusScale: 1,
        radiusMinPixels: 2,
        radiusMaxPixels: 8,
        getPosition: (d) => [d.x, d.y, 0],
        getRadius: 3.5,
        getFillColor: (d) => typeFillColor(getTypeId(d), order),
      }),
    ];
  }, [filteredPoints, typeOrder]);

  const getTooltip = useCallback(({ object }) => {
    if (!object) return null;
    const cancer = escapeHtml(getCancerTypeLabel(object));
    const tid = escapeHtml(getTypeId(object));
    const sub = getSubtypeLabel(object);
    const subHtml = sub
      ? `<div style="color:#b8c5db;font-size:12px;margin-top:4px;">Subtype: ${escapeHtml(sub)}</div>`
      : "";
    return {
      html: `
        <div style="padding:8px 10px;font:12px system-ui;max-width:280px;background:#1a2332;color:#e7ecf3;border:1px solid #3d4f64;border-radius:6px;">
          <div style="font-weight:600;margin-bottom:4px;">${escapeHtml(object.id)}</div>
          <div style="font-weight:500;">${cancer}</div>
          ${subHtml}
          <div style="color:#8b9bb4;font-size:11px;margin-top:6px;">type_id: ${tid}</div>
          <div style="color:#8b9bb4;font-size:11px;">x: ${object.x} &nbsp; y: ${object.y}</div>
        </div>
      `,
    };
  }, []);

  const totalSamples = payload?.points?.length ?? 0;
  const totalTypes = cancerTypeSummaries.length;
  const enabledTypes = visibleTypeIds.size;
  const visibleSamples = filteredPoints.length;

  const toggleType = (id) => {
    setVisibleTypeIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const hideAll = () => setVisibleTypeIds(new Set());
  const showAll = () => setVisibleTypeIds(new Set(typeOrder));

  const sidebarWidth = 320;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <header
        style={{
          padding: "10px 16px",
          borderBottom: "1px solid #2a3544",
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          gap: "16px",
          flexWrap: "wrap",
        }}
      >
        <div>
          <h1 style={{ margin: "0 0 2px", fontSize: "1.1rem" }}>Similarity map demo</h1>
          <p style={{ margin: 0, color: "var(--muted)", fontSize: "0.8rem" }}>
            Filter by cancer type (subtype in tooltip) · camera uses full study extent
          </p>
        </div>
        <label
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 4,
            fontSize: "0.68rem",
            color: "var(--muted)",
            textTransform: "uppercase",
            marginLeft: "auto",
          }}
        >
          Study file
          <select
            value={studyPath}
            onChange={(e) => setStudyPath(e.target.value)}
            style={{
              minWidth: 200,
              padding: "6px 8px",
              borderRadius: 6,
              border: "1px solid #3d4f64",
              background: "#0f1419",
              color: "#e7ecf3",
              fontSize: "0.85rem",
            }}
          >
            {STUDIES.map((s) => (
              <option key={s.path} value={s.path}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        {error && (
          <span style={{ color: "#ff6b6b", fontSize: "0.85rem" }}>
            {error} — run <code style={{ color: "#ffe66d" }}>python3 coordinate_generator.py</code> then{" "}
            <code style={{ color: "#ffe66d" }}>npm run dev</code>
          </span>
        )}
      </header>

      <div style={{ display: "flex", flex: 1, minHeight: 0, overflow: "hidden" }}>
        <aside
          aria-label="Filter by cancer type"
          style={{
            width: sidebarWidth,
            flexShrink: 0,
            borderRight: "1px solid #2a3544",
            background: "#151c28",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          {payload && (
            <>
              <div style={{ padding: "14px 14px 10px", borderBottom: "1px solid #2a3544" }}>
                <div style={{ fontSize: "0.95rem", fontWeight: 600, marginBottom: 8 }}>
                  Total samples: {totalSamples.toLocaleString()}
                </div>
                <div style={{ fontSize: "0.82rem", color: "#a8b8d0", marginBottom: 4 }}>
                  Visible samples: {visibleSamples.toLocaleString()} ({enabledTypes}/{totalTypes}{" "}
                  cancer types)
                </div>
                <div style={{ fontSize: "0.72rem", color: "#6b7c95", marginBottom: 12 }}>
                  Click a cancer type to toggle · {enabledTypes} of {totalTypes} types visible
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    onClick={hideAll}
                    style={{
                      flex: 1,
                      padding: "8px 10px",
                      borderRadius: 6,
                      border: "1px solid #4a5568",
                      background: "#1e2938",
                      color: "#e7ecf3",
                      cursor: "pointer",
                      fontSize: "0.8rem",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                    }}
                  >
                    <span aria-hidden>🚫</span> Hide all types
                  </button>
                  <button
                    type="button"
                    onClick={showAll}
                    style={{
                      flex: 1,
                      padding: "8px 10px",
                      borderRadius: 6,
                      border: "1px solid #3d6b6b",
                      background: "#1a2e2e",
                      color: "#9ed9d4",
                      cursor: "pointer",
                      fontSize: "0.8rem",
                    }}
                  >
                    Show all types
                  </button>
                </div>
              </div>
              <div
                className="type-filter-scroll"
                style={{
                  flex: 1,
                  overflowY: "auto",
                  padding: "6px 0",
                }}
              >
                {cancerTypeSummaries.map((row) => {
                  const on = visibleTypeIds.has(row.id);
                  const ci = typeOrder.indexOf(row.id);
                  const [r, g, b] = TYPE_PALETTE[ci % TYPE_PALETTE.length];
                  return (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => toggleType(row.id)}
                      style={{
                        width: "100%",
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        padding: "10px 14px",
                        border: "none",
                        borderBottom: "1px solid #242f3d",
                        background: on ? "transparent" : "rgba(0,0,0,0.2)",
                        cursor: "pointer",
                        textAlign: "left",
                        opacity: on ? 1 : 0.5,
                      }}
                    >
                      <span
                        style={{
                          width: 12,
                          height: 12,
                          borderRadius: "50%",
                          flexShrink: 0,
                          background: `rgb(${r},${g},${b})`,
                          boxShadow: "0 0 0 1px rgba(255,255,255,0.12)",
                        }}
                      />
                      <span
                        style={{
                          flex: 1,
                          fontSize: "0.8rem",
                          color: "#e2eaf5",
                          lineHeight: 1.35,
                          textDecoration: on ? "none" : "line-through",
                        }}
                      >
                        {row.name}
                      </span>
                      <span
                        style={{
                          fontSize: "0.78rem",
                          color: "#8b9bb4",
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {row.count.toLocaleString()}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </aside>

        <div
          ref={hostRef}
          style={{ flex: 1, minWidth: 0, position: "relative", background: "#121820" }}
        >
          {payload?.points?.length > 0 && (
            <DeckGL
              key={`${studyPath}-${fitKey}`}
              style={{ position: "absolute", inset: 0 }}
              views={new OrthographicView({ id: "ortho", flipY: true })}
              initialViewState={{ ortho: viewState }}
              controller={{ scrollZoom: true, dragPan: true, doubleClickZoom: true }}
              layers={layers}
              getTooltip={getTooltip}
            />
          )}
        </div>
      </div>
    </div>
  );
}
