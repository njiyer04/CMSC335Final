document.querySelectorAll("canvas.price-chart").forEach((canvas) => {
  const points = JSON.parse(canvas.dataset.points);
  const showTime = points.length > 1 && new Date(points[points.length - 1].x) - new Date(points[0].x) < 3 * 24 * 3600 * 1000;

  const highest = Math.max(...points.map((p) => p.y));
  const lowest = Math.min(...points.map((p) => p.y));
  const yMax = Math.min(100, Math.ceil((highest + 5) / 5) * 5);
  const yMin = Math.max(0, Math.floor((lowest - 5) / 5) * 5);

  const labels = points.map((p) =>
    new Date(p.x).toLocaleString("en-US", showTime ? { month: "short", day: "numeric", hour: "numeric" } : { month: "short", day: "numeric" })
  );

  new Chart(canvas, {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: `Chance of ${canvas.dataset.label}`,
          data: points.map((p) => p.y),
          borderColor: "#2563eb",
          backgroundColor: "rgba(37, 99, 235, 0.08)",
          fill: true,
          pointRadius: 0,
          borderWidth: 2,
          tension: 0.2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (ctx) => `${ctx.parsed.y.toFixed(1)}% ${canvas.dataset.label}` } },
      },
      scales: {
        y: { min: yMin, max: yMax, ticks: { callback: (v) => `${v}%` } },
        x: { ticks: { maxTicksLimit: 7, maxRotation: 0 } },
      },
    },
  });
});
