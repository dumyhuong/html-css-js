// ---------- Elements (UNCHANGED) ----------
const cityInput = document.getElementById("cityInput");
const searchBtn = document.getElementById("searchBtn");
const refreshBtn = document.getElementById("refreshBtn");

const cityNameEl = document.getElementById("cityName");
const currentDateEl = document.getElementById("currentDate");
const temperatureEl = document.getElementById("temperature");
const conditionEl = document.getElementById("condition");

const tempValueEl = document.getElementById("tempValue");
const humidityEl = document.getElementById("humidity");
const windEl = document.getElementById("wind");
const cloudsEl = document.getElementById("clouds");
const rainEl = document.getElementById("rain");

const forecastListEl = document.getElementById("forecastList");
const chartContainer = document.getElementById("chartContainer");
const chartTitleEl = document.getElementById("chartTitle");
const closeChartBtn = document.getElementById("closeChart");
const detailCanvas = document.getElementById("detailChart");
const toastEl = document.getElementById("toast");

// ---------- State (UNCHANGED) ----------
let latestWeather = null;
let latestPlaceName = "";
let latestCoords = null;
let selectedDayIndex = 0;
let selectedMetric = "temperature";
let detailChart = null;

const HOURLY_KEYS = {
    temperature: "temperature_2m",
    humidity: "relativehumidity_2m",
    wind: "windspeed_10m",
    cloud: "cloudcover",
    rain: "precipitation"
};

// ---------- Helper (UNCHANGED, except for the new function) ----------
function showToast(msg, persistent = false) {
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    if (!persistent) setTimeout(() => toastEl.classList.add("hidden"), 2500);
}
function hideToast() { toastEl.classList.add("hidden"); }
function showChart() { chartContainer.classList.remove("hidden"); }
function hideChart() {
    chartContainer.classList.add("hidden");
    if (detailChart) detailChart.destroy();
}
function compareDateOnly(iso1, iso2) {
    const a = new Date(iso1), b = new Date(iso2);
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}
function formatHourLabel(iso) {
    const d = new Date(iso);
    return `${d.getHours()}:00`;
}

// ---------- API (UNCHANGED) ----------
async function geocodeCity(name) {
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(name)}&limit=1`;
    const res = await fetch(url, { headers: { "User-Agent": "weather-web-example" } });
    const arr = await res.json();
    if (!arr.length) throw new Error("City not found");
    return { lat: Number(arr[0].lat), lon: Number(arr[0].lon), name: arr[0].display_name.split(",")[0] };
}

async function reverseGeocode(lat, lon) {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}`;
    const res = await fetch(url, { headers: { "User-Agent": "weather-web-example" } });
    const j = await res.json();
    const a = j.address || {};
    return a.city || a.town || a.village || a.state || a.county || `${lat.toFixed(2)},${lon.toFixed(2)}`;
}

async function fetchOpenMeteo(lat, lon) {
    const hourly = Object.values(HOURLY_KEYS).join(",");
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&hourly=${hourly}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto`;
    const r = await fetch(url);
    if (!r.ok) throw new Error("Weather API failed");
    return await r.json();
}

// ---------- Render (UPDATED) ----------
function weatherCodeToText(code) {
    const m = {
        0: "Clear", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
        45: "Fog", 48: "Rime fog", 51: "Light drizzle", 53: "Moderate drizzle",
        55: "Dense drizzle", 61: "Slight rain", 63: "Moderate rain",
        65: "Heavy rain", 71: "Slight snow", 73: "Moderate snow",
        75: "Heavy snow", 80: "Slight rain showers", 81: "Moderate rain showers",
        82: "Violent rain showers"
    };
    return m[code] || "Unknown";
}

// NEW HELPER FUNCTION: Calculates the daily summary value for any metric (min/max for temp, sum for rain, average for others)
function getDailyMetricValue(data, dayIndex, metric) {
    if (!data?.hourly?.time || !data?.daily?.time) return "--";

    const dayIso = data.daily.time[dayIndex];
    const metricKey = HOURLY_KEYS[metric];

    // Daily API data (Temperature & Rain)
    if (metric === 'temperature') {
        const max = data.daily.temperature_2m_max[dayIndex] ?? null;
        const min = data.daily.temperature_2m_min[dayIndex] ?? null;
        if (max !== null && min !== null) return `${Math.round(max)}° / ${Math.round(min)}°`;
        return "--";
    }

    if (metric === 'rain') {
        const prec = data.daily.precipitation_sum[dayIndex] ?? null;
        return prec !== null ? `${prec.toFixed(1)} mm` : "0.0 mm";
    }

    // Hourly API data (Humidity, Wind, Cloud): Calculate average for the day
    const values = [];
    data.hourly.time.forEach((t, i) => {
        if (compareDateOnly(t, dayIso) && data.hourly[metricKey]?.[i] != null) {
            values.push(data.hourly[metricKey][i]);
        }
    });

    if (values.length === 0) return "--";

    const avg = values.reduce((sum, v) => sum + v, 0) / values.length;

    if (metric === 'humidity') return `${Math.round(avg)}%`;
    if (metric === 'wind') return `${avg.toFixed(1)} km/h`;
    if (metric === 'cloud') return `${Math.round(avg)}%`;

    return "--";
}

function getCurrentWeather(data) {
    if (!data?.hourly?.time) return {};
    const now = new Date();
    const times = data.hourly.time;
    let closestIdx = 0;
    let minDiff = Infinity;
    for (let i = 0; i < times.length; i++) {
        const diff = Math.abs(new Date(times[i]) - now);
        if (diff < minDiff) {
            minDiff = diff;
            closestIdx = i;
        }
    }

    const temp = data.hourly.temperature_2m[closestIdx];
    const hum = data.hourly.relativehumidity_2m[closestIdx];
    const wind = data.hourly.windspeed_10m[closestIdx];
    const clouds = data.hourly.cloudcover[closestIdx];
    const rain = data.hourly.precipitation[closestIdx];
    const code = data.current_weather?.weathercode ?? 0;

    return {
        temp: temp != null ? `${temp.toFixed(1)}°C` : "--°C",
        hum: hum != null ? `${Math.round(hum)}%` : "--%",
        wind: wind != null ? `${wind.toFixed(1)} km/h` : "-- km/h",
        clouds: clouds != null ? `${clouds}%` : "--%",
        rain: rain != null ? `${rain.toFixed(1)} mm` : "0.0 mm",
        condition: weatherCodeToText(code)
    };
}

function renderMain(data) {
    const current = getCurrentWeather(data);
    temperatureEl.textContent = current.temp;
    tempValueEl.textContent = current.temp;
    humidityEl.textContent = current.hum;
    windEl.textContent = current.wind;
    cloudsEl.textContent = current.clouds;
    rainEl.textContent = current.rain;
    conditionEl.textContent = `${current.condition}, Humidity: ${current.hum}, Wind: ${current.wind}`;
    cityNameEl.textContent = latestPlaceName;
    currentDateEl.textContent = new Date().toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

// MODIFIED: Use generic metric placeholders, initialized to temperature
function renderForecast(daily) {
    forecastListEl.innerHTML = "";
    if (!daily?.time) {
        forecastListEl.innerHTML = `<p class="no-data">Không có dữ liệu dự báo.</p>`;
        return;
    }

    const count = Math.min(5, daily.time.length);
    for (let i = 0; i < count; i++) {
        const dIso = daily.time[i];
        const label = new Date(dIso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });

        // Use the new helper function for initial display (Temperature is the default metric)
        const metricValue = getDailyMetricValue(latestWeather, i, 'temperature');
        const metricLabelText = metricLabel('temperature');

        const card = document.createElement("div");
        card.className = "forecast-card";
        card.dataset.dayIndex = i;
        card.innerHTML = `
            <div class="date">${label}</div>
            <div class="metric-label">${metricLabelText}</div>
            <div class="metric-value">${metricValue}</div>
        `;
        card.addEventListener("click", () => {
            selectedDayIndex = i;
            // When a card is clicked, we call updateChartForSelectedDay which now updates all cards
            updateChartForSelectedDay();
        });
        forecastListEl.appendChild(card);
    }
}

function metricLabel(key) {
    return key === 'temperature' ? 'Temperature (°C)' :
        key === 'humidity' ? 'Humidity (%)' :
            key === 'wind' ? 'Wind (km/h)' :
                key === 'cloud' ? 'Cloudiness (%)' : 'Rain (mm)';
}

// ---------- Chart + Update (UPDATED) ----------
function updateMainForSelectedDay(dayIso) {
    const idx = latestWeather.daily.time.findIndex(t => compareDateOnly(t, dayIso));
    if (idx === -1) return;

    // The main section is updated to show a summary for the selected day based on the metric
    const maxTemp = latestWeather.daily.temperature_2m_max[idx];
    const minTemp = latestWeather.daily.temperature_2m_min[idx];
    const precSum = latestWeather.daily.precipitation_sum[idx];

    const avgTemp = (maxTemp + minTemp) / 2;

    // For other metrics, we can calculate and display the daily average
    const avgHum = getDailyMetricValue(latestWeather, idx, 'humidity');
    const avgWind = getDailyMetricValue(latestWeather, idx, 'wind');
    const avgClouds = getDailyMetricValue(latestWeather, idx, 'cloud');

    // Update main display
    temperatureEl.textContent = selectedMetric === 'temperature' ? `${avgTemp.toFixed(1)}°C` : getDailyMetricValue(latestWeather, idx, selectedMetric);
    tempValueEl.textContent = `${avgTemp.toFixed(1)}°C`; // Keep temperature in the details card for consistency
    humidityEl.textContent = avgHum;
    windEl.textContent = avgWind;
    cloudsEl.textContent = avgClouds;
    rainEl.textContent = `${precSum.toFixed(1)} mm`;
}

// MODIFIED: Added logic to update all forecast cards with the selected metric
function updateChartForSelectedDay() {
    if (!latestWeather?.daily) return;

    const dayIso = latestWeather.daily.time[selectedDayIndex];
    const metricKey = HOURLY_KEYS[selectedMetric];
    const labels = [];
    const values = [];

    latestWeather.hourly.time.forEach((t, i) => {
        if (compareDateOnly(t, dayIso)) {
            labels.push(formatHourLabel(t));
            values.push(latestWeather.hourly[metricKey]?.[i] ?? null);
        }
    });

    if (values.length === 0) return;
    if (detailChart) detailChart.destroy();

    detailChart = new Chart(detailCanvas.getContext("2d"), {
        type: "line",
        data: {
            labels,
            datasets: [{
                label: metricLabel(selectedMetric),
                data: values,
                borderColor: "#3b82f6",
                backgroundColor: "rgba(59,130,246,0.2)",
                fill: true,
                tension: 0.3,
                pointRadius: 2
            }]
        },
        options: { responsive: true, plugins: { legend: { display: false } } }
    });

    // Get the full label (e.g., 'Temperature (°C)') for updating cards
    const currentMetricLabel = metricLabel(selectedMetric);

    // --- NEW LOGIC TO UPDATE ALL FORECAST CARDS ---
    document.querySelectorAll(".forecast-card").forEach(el => {
        const dayIndex = Number(el.dataset.dayIndex);

        // 1. Get the new metric value for this day
        const metricValue = getDailyMetricValue(latestWeather, dayIndex, selectedMetric);

        // 2. Update the card's display elements
        const labelEl = el.querySelector(".metric-label");
        const valueEl = el.querySelector(".metric-value");

        if (labelEl) labelEl.textContent = currentMetricLabel;
        if (valueEl) valueEl.textContent = metricValue;

        // 3. Toggle active class
        el.classList.toggle("active", dayIndex === selectedDayIndex);
    });
    // --- END NEW LOGIC ---

    chartTitleEl.textContent = `${currentMetricLabel} — ${new Date(dayIso).toLocaleDateString(undefined, {
        weekday: "short", day: "numeric", month: "short"
    })}`;

    showChart();
    updateMainForSelectedDay(dayIso);
}

// ---------- Interactions (UNCHANGED) ----------
function setupMetricCardClicks() {
    document.querySelectorAll('.card').forEach(card => {
        const type = (card.dataset.type || '').toLowerCase();
        card.addEventListener('click', () => {
            let key;
            switch (type) {
                case 'temperature': key = 'temperature'; break;
                case 'humidity': key = 'humidity'; break;
                case 'wind': key = 'wind'; break;
                case 'clouds': key = 'cloud'; break;
                case 'rain': key = 'rain'; break;
                default: return;
            }
            selectedMetric = key;
            document.querySelectorAll('.card').forEach(c => c.classList.remove('active'));
            card.classList.add('active');
            // This call now updates the chart AND all forecast cards
            updateChartForSelectedDay();
        });
    });
}

// ---------- Main Flow (UNCHANGED) ----------
async function searchCity(name) {
    showToast("Đang tìm kiếm...");
    try {
        const geo = await geocodeCity(name);
        latestPlaceName = geo.name;
        latestCoords = { lat: geo.lat, lon: geo.lon };
        const w = await fetchOpenMeteo(geo.lat, geo.lon);
        latestWeather = w;
        renderMain(w);
        renderForecast(w.daily);
        selectedDayIndex = 0;
        updateChartForSelectedDay();
        hideToast();
    } catch (err) { showToast(err.message || "Lỗi khi tìm kiếm", true); }
}

async function refreshWeather() {
    if (!latestCoords) { showToast("Chưa có tọa độ"); return; }
    showToast("Đang làm mới...");
    const w = await fetchOpenMeteo(latestCoords.lat, latestCoords.lon);
    latestWeather = w;
    renderMain(w);
    renderForecast(w.daily);
    updateChartForSelectedDay();
    hideToast();
}

async function init() {
    setupMetricCardClicks();
    if (closeChartBtn) closeChartBtn.addEventListener("click", hideChart);
    if (refreshBtn) refreshBtn.addEventListener("click", refreshWeather);
    if (searchBtn) searchBtn.addEventListener("click", () => {
        const q = cityInput.value.trim();
        if (q) searchCity(q);
        else showToast("Nhập tên thành phố", true);
    });
    cityInput.addEventListener("keydown", e => { if (e.key === "Enter") searchBtn.click(); });

    showToast("Đang định vị...");
    try {
        const pos = await new Promise(resolve => {
            if (!navigator.geolocation) resolve(null);
            else navigator.geolocation.getCurrentPosition(p => resolve(p.coords), () => resolve(null), { timeout: 8000 });
        });
        if (pos) {
            latestPlaceName = await reverseGeocode(pos.latitude, pos.longitude);
            latestCoords = { lat: pos.latitude, lon: pos.longitude };
            const w = await fetchOpenMeteo(pos.latitude, pos.longitude);
            latestWeather = w;
            renderMain(w);
            renderForecast(w.daily);
            selectedDayIndex = 0;
            updateChartForSelectedDay();
            hideToast();
        } else searchCity("Hanoi");
    } catch { hideToast(); searchCity("Hanoi"); }
}

// ---------- Start (UNCHANGED) ----------
init();