import { useEffect, useMemo, useRef, useState } from 'react';
import { useScrollReveal } from '../hooks/useScrollReveal';
import { critiqueStats, exoplanets, referencePlanets } from '../data/planets';
import './Critique.css';

const PADDING = { left: 58, right: 24, top: 22, bottom: 48 };

function buildScatterData() {
  const all = [...referencePlanets, ...exoplanets];
  return all
    .filter((p) => Number.isFinite(p.insolation) && p.insolation > 0 && Number.isFinite(p.EHS))
    .map((p) => {
      const binary = p.binaryHabitable ?? (p.insolation >= 0.25 && p.insolation <= 1.5 && p.radius <= 1.6);
      const ehs = Math.round(p.EHS * 1000) / 10;
      return {
        name: p.name,
        host: p.host,
        x: Math.log10(p.insolation),
        insolation: p.insolation,
        y: ehs,
        binary,
        disagreement: binary === false && ehs >= 50,
      };
    });
}

function makeInitialView(points) {
  const xs = points.map((p) => p.x);
  return {
    xMin: Math.min(...xs) - 0.12,
    xMax: Math.max(...xs) + 0.12,
    yMin: 0,
    yMax: 100,
  };
}

function clampView(view, bounds) {
  const minXSpan = 0.35;
  const minYSpan = 12;
  let { xMin, xMax, yMin, yMax } = view;
  if (xMax - xMin < minXSpan) {
    const mid = (xMin + xMax) / 2;
    xMin = mid - minXSpan / 2;
    xMax = mid + minXSpan / 2;
  }
  if (yMax - yMin < minYSpan) {
    const mid = (yMin + yMax) / 2;
    yMin = mid - minYSpan / 2;
    yMax = mid + minYSpan / 2;
  }
  if (xMin < bounds.xMin) {
    xMax += bounds.xMin - xMin;
    xMin = bounds.xMin;
  }
  if (xMax > bounds.xMax) {
    xMin -= xMax - bounds.xMax;
    xMax = bounds.xMax;
  }
  if (yMin < bounds.yMin) {
    yMax += bounds.yMin - yMin;
    yMin = bounds.yMin;
  }
  if (yMax > bounds.yMax) {
    yMin -= yMax - bounds.yMax;
    yMax = bounds.yMax;
  }
  return {
    xMin: Math.max(bounds.xMin, xMin),
    xMax: Math.min(bounds.xMax, xMax),
    yMin: Math.max(bounds.yMin, yMin),
    yMax: Math.min(bounds.yMax, yMax),
  };
}

function formatFlux(logValue) {
  const value = 10 ** logValue;
  if (value >= 100) return value.toFixed(0);
  if (value >= 10) return value.toFixed(1);
  if (value >= 1) return value.toFixed(2);
  return value.toPrecision(2);
}

function InteractiveFluxChart({ points }) {
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const dragRef = useRef(null);
  const initialView = useMemo(() => makeInitialView(points), [points]);
  const bounds = useMemo(
    () => ({
      xMin: initialView.xMin,
      xMax: initialView.xMax,
      yMin: 0,
      yMax: 100,
    }),
    [initialView]
  );
  const [view, setView] = useState(initialView);
  const [size, setSize] = useState({ width: 900, height: 430 });
  const [hover, setHover] = useState(null);

  useEffect(() => {
    setView(initialView);
  }, [initialView]);

  useEffect(() => {
    if (!wrapRef.current) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      setSize({
        width: Math.max(320, Math.round(entry.contentRect.width)),
        height: entry.contentRect.width < 620 ? 360 : 430,
      });
    });
    observer.observe(wrapRef.current);
    return () => observer.disconnect();
  }, []);

  const transforms = useMemo(() => {
    const plotW = Math.max(1, size.width - PADDING.left - PADDING.right);
    const plotH = Math.max(1, size.height - PADDING.top - PADDING.bottom);
    return {
      plotW,
      plotH,
      xToPx: (x) => PADDING.left + ((x - view.xMin) / (view.xMax - view.xMin)) * plotW,
      yToPx: (y) => PADDING.top + (1 - (y - view.yMin) / (view.yMax - view.yMin)) * plotH,
      pxToX: (px) => view.xMin + ((px - PADDING.left) / plotW) * (view.xMax - view.xMin),
      pxToY: (py) => view.yMin + (1 - (py - PADDING.top) / plotH) * (view.yMax - view.yMin),
    };
  }, [size, view]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size.width * dpr);
    canvas.height = Math.round(size.height * dpr);
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.width, size.height);

    const { xToPx, yToPx, plotW, plotH } = transforms;
    const plotLeft = PADDING.left;
    const plotRight = PADDING.left + plotW;
    const plotTop = PADDING.top;
    const plotBottom = PADDING.top + plotH;

    ctx.fillStyle = 'rgba(5, 6, 10, 0.36)';
    ctx.fillRect(plotLeft, plotTop, plotW, plotH);

    const hzStart = Math.ceil(view.xMin);
    const hzEnd = Math.floor(view.xMax);
    ctx.fillStyle = 'rgba(74, 255, 158, 0.07)';
    const habLeft = xToPx(Math.log10(0.25));
    const habRight = xToPx(Math.log10(1.5));
    ctx.fillRect(Math.max(plotLeft, habLeft), plotTop, Math.min(plotRight, habRight) - Math.max(plotLeft, habLeft), plotH);

    ctx.strokeStyle = 'rgba(197, 208, 236, 0.16)';
    ctx.lineWidth = 1;
    ctx.font = '11px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.fillStyle = '#c5d0ec';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let x = hzStart; x <= hzEnd; x += 1) {
      const px = xToPx(x);
      ctx.beginPath();
      ctx.moveTo(px, plotTop);
      ctx.lineTo(px, plotBottom);
      ctx.stroke();
      ctx.fillText(formatFlux(x), px, plotBottom + 10);
    }

    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let y = Math.ceil(view.yMin / 10) * 10; y <= view.yMax; y += 10) {
      const py = yToPx(y);
      ctx.beginPath();
      ctx.moveTo(plotLeft, py);
      ctx.lineTo(plotRight, py);
      ctx.stroke();
      if (y % 20 === 0) ctx.fillText(String(y), plotLeft - 10, py);
    }

    const thresholdY = yToPx(50);
    ctx.strokeStyle = 'rgba(245, 248, 255, 0.55)';
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(plotLeft, thresholdY);
    ctx.lineTo(plotRight, thresholdY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.save();
    ctx.beginPath();
    ctx.rect(plotLeft, plotTop, plotW, plotH);
    ctx.clip();
    const drawPoint = (p, color, radius, alpha) => {
      if (p.x < view.xMin || p.x > view.xMax || p.y < view.yMin || p.y > view.yMax) return;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(xToPx(p.x), yToPx(p.y), radius, 0, Math.PI * 2);
      ctx.fill();
    };
    points.forEach((p) => {
      if (!p.binary && !p.disagreement) drawPoint(p, '#64708f', 1.6, 0.38);
    });
    points.forEach((p) => {
      if (p.binary) drawPoint(p, '#4aff9e', 2.4, 0.88);
      else if (p.disagreement) drawPoint(p, '#ffb347', 2.4, 0.86);
    });
    if (hover) {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(xToPx(hover.x), yToPx(hover.y), 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(197, 208, 236, 0.34)';
    ctx.strokeRect(plotLeft, plotTop, plotW, plotH);
    ctx.fillStyle = '#f5f8ff';
    ctx.font = '12px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Insolation Flux (Earth units, log scale)', plotLeft + plotW / 2, size.height - 10);
    ctx.save();
    ctx.translate(15, plotTop + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('EHS Score', 0, 0);
    ctx.restore();
  }, [hover, points, size, transforms, view]);

  const updateHover = (event) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    let nearest = null;
    let best = 144;
    for (const p of points) {
      if (p.x < view.xMin || p.x > view.xMax || p.y < view.yMin || p.y > view.yMax) continue;
      const dx = transforms.xToPx(p.x) - px;
      const dy = transforms.yToPx(p.y) - py;
      const d = dx * dx + dy * dy;
      if (d < best) {
        best = d;
        nearest = { ...p, left: transforms.xToPx(p.x), top: transforms.yToPx(p.y) };
      }
    }
    setHover(nearest);
  };

  const handleWheel = (event) => {
    event.preventDefault();
    const rect = canvasRef.current.getBoundingClientRect();
    const mouseX = transforms.pxToX(event.clientX - rect.left);
    const mouseY = transforms.pxToY(event.clientY - rect.top);
    const zoom = Math.exp(event.deltaY * 0.0012);
    const next = {
      xMin: mouseX - (mouseX - view.xMin) * zoom,
      xMax: mouseX + (view.xMax - mouseX) * zoom,
      yMin: mouseY - (mouseY - view.yMin) * zoom,
      yMax: mouseY + (view.yMax - mouseY) * zoom,
    };
    setView(clampView(next, bounds));
  };

  const handlePointerDown = (event) => {
    const rect = canvasRef.current.getBoundingClientRect();
    dragRef.current = {
      id: event.pointerId,
      startX: event.clientX - rect.left,
      startY: event.clientY - rect.top,
      view,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event) => {
    if (dragRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const dx = event.clientX - rect.left - dragRef.current.startX;
      const dy = event.clientY - rect.top - dragRef.current.startY;
      const xSpan = dragRef.current.view.xMax - dragRef.current.view.xMin;
      const ySpan = dragRef.current.view.yMax - dragRef.current.view.yMin;
      const next = {
        xMin: dragRef.current.view.xMin - (dx / transforms.plotW) * xSpan,
        xMax: dragRef.current.view.xMax - (dx / transforms.plotW) * xSpan,
        yMin: dragRef.current.view.yMin + (dy / transforms.plotH) * ySpan,
        yMax: dragRef.current.view.yMax + (dy / transforms.plotH) * ySpan,
      };
      setView(clampView(next, bounds));
      return;
    }
    updateHover(event);
  };

  const handlePointerUp = (event) => {
    dragRef.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  };

  return (
    <div className="critique__canvas-wrap" ref={wrapRef}>
      <div className="critique__chart-toolbar">
        <span className="mono">Wheel: zoom · Drag: pan · Hover: inspect</span>
        <button type="button" onClick={() => setView(initialView)}>
          Reset view
        </button>
      </div>
      <canvas
        ref={canvasRef}
        className="critique__canvas"
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setHover(null)}
        onPointerUp={handlePointerUp}
      />
      {hover && (
        <div
          className="critique__tooltip glass-panel"
          style={{
            left: Math.min(size.width - 230, Math.max(8, hover.left + 14)),
            top: Math.max(8, hover.top - 82),
          }}
        >
          <strong>{hover.name}</strong>
          <span>{hover.host || 'Unknown host'}</span>
          <span>Flux: {hover.insolation.toPrecision(4)}</span>
          <span>EHS: {hover.y.toFixed(1)}</span>
        </div>
      )}
      <div className="critique__legend">
        <span><i className="is-green" />Binary accepted</span>
        <span><i className="is-orange" />EHS high, binary rejects</span>
        <span><i className="is-gray" />Other rejected planets</span>
      </div>
    </div>
  );
}

export default function Critique() {
  const ref = useScrollReveal({ selector: '.critique__stat, .critique__chart', y: 24 });
  const data = useMemo(() => buildScatterData(), []);

  return (
    <section className="critique" id="critique" ref={ref}>
      <div className="critique__inner">
        <div className="eyebrow">The critique</div>
        <h2 className="critique__title">Where the binary method breaks down</h2>
        <p className="critique__sub">
          Across {critiqueStats.totalScored.toLocaleString()} confirmed exoplanets,
          every planet passing NASA's binary criteria also scores highly on EHS
          - zero false positives. But the binary method has a different
          problem.
        </p>

        <div className="critique__stats">
          <div className="critique__stat">
            <span className="critique__stat-value mono">{critiqueStats.binaryFlagged}</span>
            <span className="critique__stat-label">planets pass NASA's binary cutoff</span>
          </div>
          <div className="critique__stat critique__stat--highlight">
            <span className="critique__stat-value mono">{critiqueStats.disagreements}</span>
            <span className="critique__stat-label">
              score highly on EHS despite failing it ({critiqueStats.disagreementPct}%)
            </span>
          </div>
          <div className="critique__stat">
            <span className="critique__stat-value mono">{critiqueStats.falsePositives}</span>
            <span className="critique__stat-label">false positives relative to EHS</span>
          </div>
        </div>

        <div className="critique__chart glass-panel">
          <h3>EHS score vs. insolation flux</h3>
          <InteractiveFluxChart points={data} />
          <p className="critique__chart-caption">
            Green band marks NASA's accepted flux window. Orange points score
            &ge;50 on EHS while falling outside the binary criteria - the
            disagreement cluster sits right at the window's edge.
          </p>
        </div>

        <div className="critique__breakdown">
          <h3>Why the disagreement happens</h3>
          <div className="critique__breakdown-grid">
            <div className="critique__breakdown-item">
              <span className="critique__breakdown-pct mono">{Math.round((critiqueStats.fluxOnly / critiqueStats.disagreements) * 100)}%</span>
              <span>Fail on flux alone - size is plausible, flux is just outside NASA's narrow band</span>
            </div>
            <div className="critique__breakdown-item">
              <span className="critique__breakdown-pct mono">{Math.round((critiqueStats.radiusOnly / critiqueStats.disagreements) * 100)}%</span>
              <span>Fail on radius alone - should be read cautiously, see limitations</span>
            </div>
            <div className="critique__breakdown-item">
              <span className="critique__breakdown-pct mono">{Math.round((critiqueStats.both / critiqueStats.disagreements) * 100)}%</span>
              <span>Fail on both - EHS compensates via other strong factors</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
