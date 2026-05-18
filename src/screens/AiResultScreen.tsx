import React, { useState } from "react";
import GridLayout from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";
import { Card } from "../components/Card";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
  LineChart,
  Line,
} from "recharts";

export default function AiResultScreen({
  results,
  setResults,
}: {
  results: any[];
  setResults: React.Dispatch<React.SetStateAction<any[]>>;
}) {
  const [layout, setLayout] = useState(
    results.map((_, i) => ({
      i: i.toString(),
      x: (i % 2) * 6,
      y: Math.floor(i / 2) * 5,
      w: 6,
      h: 6,
    }))
  );

  const colorPalette = ["#10b981", "#3b82f6", "#f59e0b", "#ef4444"];

  function removeTile(index: number) {
    setResults((prev) => prev.filter((_, i) => i !== index));
  }

  function renderChart(result: any) {
    if (!result?.chart) return null;
    const { chart_type, x_field, y_field } = result.chart;
    const rows = result.rows || [];
    const numericY =
      typeof y_field === "string" ? [y_field] : Array.isArray(y_field) ? y_field : [];

    switch (chart_type) {
      case "bar":
        return (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows}>
              <XAxis dataKey={x_field} />
              <YAxis />
              <Tooltip />
              <Legend />
              {numericY.map((y, i) => (
                <Bar key={y} dataKey={y} fill={colorPalette[i % colorPalette.length]} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        );
      case "line":
        return (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows}>
              <XAxis dataKey={x_field} />
              <YAxis />
              <Tooltip />
              <Legend />
              {numericY.map((y, i) => (
                <Line
                  key={y}
                  type="monotone"
                  dataKey={y}
                  stroke={colorPalette[i % colorPalette.length]}
                  strokeWidth={3}
                  dot={{ r: 4 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        );
      default:
        return <p>Keine unterstützte Diagrammart: {chart_type}</p>;
    }
  }

  return (
    <div className="w-screen h-screen bg-emerald-50 p-4 overflow-hidden flex flex-col">
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold text-emerald-700 ml-2">📊 KI-Dashboard</h1>
      </div>

      <div className="flex-grow overflow-auto">
        <GridLayout
          className="layout"
          layout={layout}
          onLayoutChange={setLayout}
          cols={12}
          rowHeight={70}
          width={window.innerWidth - 40}
          draggableHandle=".drag-handle"
          isResizable
          isDraggable
        >
          {results.map((result, i) => (
            <div key={i.toString()} className="p-2">
              <Card>
                <div className="flex justify-between items-center mb-2 drag-handle cursor-move">
                  <span className="text-xs text-gray-400">⇅ Bewegen / Größe ändern</span>
                  <button
                    onClick={() => removeTile(i)}
                    className="text-red-500 hover:text-red-700 text-sm"
                  >
                    ✕ Entfernen
                  </button>
                </div>
                {result.summary && (
                  <p className="text-sm text-gray-600 italic mb-2">{result.summary}</p>
                )}
                <div style={{ height: "300px" }}>{renderChart(result)}</div>
                <details className="mt-3">
                  <summary className="cursor-pointer text-blue-600 text-sm">
                    SQL anzeigen
                  </summary>
                  <pre className="text-xs bg-gray-100 p-2 rounded whitespace-pre-wrap border">
                    {typeof result.sql === "string"
                      ? result.sql
                      : JSON.stringify(result.sql, null, 2)}
                  </pre>
                </details>
              </Card>
            </div>
          ))}
        </GridLayout>
      </div>
    </div>
  );
}
