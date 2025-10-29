// ---------- Elements (Định nghĩa các phần tử DOM) ----------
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

// ---------- State (Trạng thái toàn cục) ----------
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

// ---------- Helper Functions (Các hàm hỗ trợ) ----------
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

function getHourlyIndexForTime(isoTime) {
    if (!latestWeather || !latestWeather.hourly || !latestWeather.hourly.time) return -1;
    const hourPrefix = isoTime.substring(0, 13);
    return latestWeather.hourly.time.findIndex(t => t.startsWith(hourPrefix));
}

function weatherCodeToText(code) {
    const m = {
        0: "Trời quang", 1: "Quang đãng", 2: "Mây rải rác", 3: "Trời u ám",
        45: "Sương mù", 48: "Sương giá", 51: "Mưa phùn nhẹ", 53: "Mưa phùn vừa",
        55: "Mưa phùn dày", 61: "Mưa nhẹ", 63: "Mưa vừa",
        65: "Mưa to", 71: "Tuyết nhẹ", 73: "Tuyết vừa",
        75: "Tuyết dày", 80: "Mưa rào nhẹ", 81: "Mưa rào vừa",
        82: "Mưa rào bạo lực"
    };
    return m[code] || "Không xác định";
}

function metricLabel(key) {
    return key === 'temperature' ? 'Nhiệt độ (°C)' :
        key === 'humidity' ? 'Độ ẩm (%)' :
            key === 'wind' ? 'Gió (km/h)' :
                key === 'cloud' ? 'Mây (%)' : 'Mưa (mm)';
}

// ---------- API Calls (Gọi API) ----------
async function geocodeCity(name) {
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(name)}&limit=1`;
    const res = await fetch(url, { headers: { "User-Agent": "weather-web-example" } });
    const arr = await res.json();
    if (!arr.length) throw new Error("Không tìm thấy thành phố");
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
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&hourly=${hourly}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weathercode&timezone=auto`;
    const r = await fetch(url);
    if (!r.ok) throw new Error("Lỗi kết nối API thời tiết");
    return await r.json();
}

// ---------- Render Functions (Hiển thị) ----------

function renderMain() {
    // Cập nhật tên thành phố và ngày tháng (sẽ được ghi đè trong updateMainForSelectedDay)
    cityNameEl.textContent = latestPlaceName;
    currentDateEl.textContent = new Date().toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

function renderForecast(daily) {
    forecastListEl.innerHTML = "";
    if (!daily?.time) {
        forecastListEl.innerHTML = `<p class="empty-msg text-center text-gray-500 col-span-5">Không có dữ liệu dự báo.</p>`;
        return;
    }

    const count = Math.min(5, daily.time.length);
    for (let i = 0; i < count; i++) {
        const dIso = daily.time[i];
        const label = new Date(dIso).toLocaleDateString("vi-VN", { weekday: 'short', day: 'numeric' });
        const max = daily.temperature_2m_max[i];
        const min = daily.temperature_2m_min[i];
        const prec = daily.precipitation_sum[i] ?? 0;

        const dayCard = document.createElement("div");
        dayCard.className = "forecast-day-card";
        dayCard.dataset.dayIndex = i;

        dayCard.innerHTML = `
                    <p class="day-name">${label}</p>
                    <p class="temp-range">${Math.round(max)}° / ${Math.round(min)}°</p>
                    <p class="precipitation">
                        <span class="material-symbols-outlined">rainy</span>
                        ${prec.toFixed(1)} mm
                    </p>
                `;

        dayCard.addEventListener("click", () => {
            selectedDayIndex = i;
            updateChartForSelectedDay();
        });

        forecastListEl.appendChild(dayCard);
    }

    // Chọn mặc định ngày đầu tiên
    if (forecastListEl.children.length > 0) {
        forecastListEl.children[0].classList.add("active");
    }
}

// ---------- Core Update Logic (Cập nhật giao diện chính) ----------
function updateMainForSelectedDay(dayIso) {
    if (!latestWeather || !latestWeather.daily) return;

    const dailyTimes = latestWeather.daily.time;
    const idx = dailyTimes.findIndex(t => compareDateOnly(t, dayIso));
    if (idx === -1) return;

    const isToday = idx === 0;

    let mainTemp, mainConditionText, infoTemp, infoHumidity, infoWind, infoClouds, infoRain;

    // --- CASE 1: TODAY (Current Real-time Data) ---
    if (isToday && latestWeather.current_weather) {
        const current = latestWeather.current_weather;
        const currentHourIdx = getHourlyIndexForTime(current.time);

        // 1. MAIN DISPLAY
        mainTemp = current.temperature;
        const weatherText = weatherCodeToText(current.weathercode);
        const maxDaily = latestWeather.daily.temperature_2m_max[0];
        const minDaily = latestWeather.daily.temperature_2m_min[0];
        mainConditionText = `${weatherText} | Max: ${Math.round(maxDaily)}° / Min: ${Math.round(minDaily)}°`;

        // 2. INFO CARDS (Lấy dữ liệu tại thời điểm hiện tại từ hourly)
        infoTemp = current.temperature;
        infoRain = latestWeather.daily.precipitation_sum[0] ?? 0; // Daily Sum for Rain today

        if (currentHourIdx !== -1) {
            // Lấy các thông số khác từ dữ liệu hourly tại giờ hiện tại
            infoHumidity = latestWeather.hourly.relativehumidity_2m[currentHourIdx];
            infoWind = latestWeather.hourly.windspeed_10m[currentHourIdx];
            infoClouds = latestWeather.hourly.cloudcover[currentHourIdx];
        } else {
            infoHumidity = null; infoWind = null; infoClouds = null;
        }

    }
    // --- CASE 2: FORECAST DAYS (Dữ liệu Trung bình) ---
    else {
        const daily = latestWeather.daily;
        const maxTemp = daily.temperature_2m_max[idx];
        const minTemp = daily.temperature_2m_min[idx];
        const precSum = daily.precipitation_sum[idx] ?? 0;
        const avgTemp = (maxTemp + minTemp) / 2;

        const hourly = latestWeather.hourly;
        const sameDayIdx = hourly.time.map((t, i) => ({ t, i })).filter(o => compareDateOnly(o.t, dayIso));

        const getAvg = arr => {
            const valid = arr.filter(v => typeof v === "number" && !isNaN(v));
            return valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null;
        };

        // 1. MAIN DISPLAY
        mainTemp = avgTemp;
        mainConditionText = `TB ngày | Max: ${Math.round(maxTemp)}° / Min: ${Math.round(minTemp)}°`;

        // 2. INFO CARDS (Giá trị trung bình của ngày)
        infoTemp = avgTemp;
        infoHumidity = getAvg(sameDayIdx.map(o => hourly.relativehumidity_2m[o.i]));
        infoWind = getAvg(sameDayIdx.map(o => hourly.windspeed_10m[o.i]));
        infoClouds = getAvg(sameDayIdx.map(o => hourly.cloudcover[o.i]));
        infoRain = precSum; // Daily sum for Rain
    }

    // --- FINAL UPDATE TO DOM ---
    temperatureEl.textContent = `${Math.round(mainTemp)}°C`;
    conditionEl.textContent = mainConditionText;

    cityNameEl.textContent = latestPlaceName;
    currentDateEl.textContent = new Date(dayIso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

    // Update Info Cards
    tempValueEl.textContent = `${Math.round(infoTemp)}°C`;
    humidityEl.textContent = infoHumidity ? `${Math.round(infoHumidity)}%` : "--%";
    windEl.textContent = infoWind ? `${infoWind.toFixed(1)} km/h` : "-- km/h";
    cloudsEl.textContent = infoClouds ? `${Math.round(infoClouds)}%` : "--%";
    infoRain = infoRain ?? 0;
    rainEl.textContent = `${infoRain.toFixed(1)} mm`;
}

// ---------- Chart Logic (Biểu đồ) ----------
function updateChartForSelectedDay() {
    if (!latestWeather?.daily || latestWeather.daily.time.length === 0) return;

    if (selectedDayIndex >= latestWeather.daily.time.length) {
        selectedDayIndex = 0;
    }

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

    if (values.length === 0) {
        if (detailChart) detailChart.destroy();
        chartTitleEl.textContent = "Không có dữ liệu hourly.";
        showChart();
        return;
    }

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

    chartTitleEl.textContent = `${metricLabel(selectedMetric)} — ${new Date(dayIso).toLocaleDateString(undefined, {
        weekday: "short", day: "numeric", month: "short"
    })}`;

    // Cập nhật trạng thái active của thẻ dự báo
    document.querySelectorAll(".forecast-day-card").forEach(el =>
        el.classList.toggle("active", Number(el.dataset.dayIndex) === selectedDayIndex)
    );

    // Cập nhật các thông số hiển thị chính
    updateMainForSelectedDay(dayIso);
    showChart();
}

// ---------- Event Listeners (Xử lý sự kiện) ----------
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
            if (latestWeather) updateChartForSelectedDay();
        });
    });
}

// ---------- Main Flow (Luồng chính) ----------
async function searchCity(name) {
    showToast("Đang tìm kiếm...");
    try {
        const geo = await geocodeCity(name);
        latestPlaceName = geo.name;
        latestCoords = { lat: geo.lat, lon: geo.lon };
        const w = await fetchOpenMeteo(geo.lat, geo.lon);
        latestWeather = w;
        renderMain();
        renderForecast(w.daily);
        selectedDayIndex = 0;
        updateChartForSelectedDay();
        hideToast();
    } catch (err) {
        showToast(err.message || "Lỗi khi tìm kiếm thành phố hoặc API thời tiết", true);
    }
}

async function refreshWeather() {
    if (!latestCoords) { showToast("Chưa có tọa độ, vui lòng tìm kiếm thành phố", true); return; }
    showToast("Đang làm mới...");
    try {
        const w = await fetchOpenMeteo(latestCoords.lat, latestCoords.lon);
        latestWeather = w;
        renderMain();
        renderForecast(w.daily);
        updateChartForSelectedDay();
        hideToast();
    } catch (err) {
        showToast(err.message || "Lỗi khi làm mới", true);
    }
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

    // Mặc định chọn thẻ nhiệt độ đầu tiên
    const initialTempCard = document.querySelector('.card[data-type="Temperature"]');
    if (initialTempCard) initialTempCard.classList.add('active');

    showToast("Đang định vị...");
    try {
        const pos = await new Promise(resolve => {
            if (!navigator.geolocation) resolve(null);
            // Lấy tọa độ hiện tại, timeout 8s
            else navigator.geolocation.getCurrentPosition(p => resolve(p.coords), () => resolve(null), { timeout: 8000 });
        });

        if (pos) {
            // Reverse geocode để lấy tên địa điểm
            latestPlaceName = await reverseGeocode(pos.latitude, pos.longitude);
            latestCoords = { lat: pos.latitude, lon: pos.longitude };

            const w = await fetchOpenMeteo(pos.latitude, pos.longitude);
            latestWeather = w;

            renderMain();
            renderForecast(w.daily);
            selectedDayIndex = 0;
            updateChartForSelectedDay();

            hideToast();
        } else {
            // Nếu không lấy được vị trí, mặc định tìm kiếm Hà Nội
            searchCity("Hanoi");
        }
    } catch (e) {
        hideToast();
        console.error("Lỗi khởi tạo hoặc Geolocation:", e);
        searchCity("Hanoi");
    }
}

const ACCURACY_THRESHOLD = 100000; // 10 km thay vì 100 km để chính xác hơn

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

    const initialTempCard = document.querySelector('.card[data-type="Temperature"]');
    if (initialTempCard) initialTempCard.classList.add('active');

    showToast("Đang định vị...");

    try {
        let pos = null;
        if (navigator.geolocation) {
            pos = await new Promise(resolve => {
                const timeoutId = setTimeout(() => resolve(null), 8000);

                navigator.geolocation.getCurrentPosition(
                    p => {
                        clearTimeout(timeoutId);
                        if (p.coords.accuracy > ACCURACY_THRESHOLD) {
                            console.warn(`⚠️ Độ chính xác thấp (${p.coords.accuracy.toFixed(0)}m).`);
                            resolve(null);
                        } else {
                            resolve(p.coords);
                        }
                    },
                    err => {
                        console.warn('❌ Lỗi Geolocation:', err.message);
                        clearTimeout(timeoutId);
                        resolve(null);
                    },
                    {
                        enableHighAccuracy: true,
                        timeout: 7500,
                        maximumAge: 0
                    }
                );
            });
        }

        if (pos) {
            const { latitude, longitude } = pos;
            let placeName = await reverseGeocode(latitude, longitude);

            // Kiểm tra xem vị trí có nằm trong khu vực TP.HCM không (dựa theo lat/lon)
            // Tọa độ TP.HCM khoảng: lat 10.75–10.85, lon 106.6–106.8
            if (latitude >= 10.7 && latitude <= 10.9 && longitude >= 106.5 && longitude <= 106.9) {
                placeName = "TP. Hồ Chí Minh";
            }

            latestPlaceName = placeName;
            latestCoords = { lat: latitude, lon: longitude };

            const w = await fetchOpenMeteo(latitude, longitude);
            latestWeather = w;

            renderMain();
            renderForecast(w.daily);
            selectedDayIndex = 0;
            updateChartForSelectedDay();

            hideToast();
        } else {
            showToast("Không thể định vị chính xác. Đang tải thời tiết mặc định (Hà Nội)...", true);
            setTimeout(() => hideToast(), 3000);
            await searchCity("Hanoi");
        }
    } catch (e) {
        hideToast();
        console.error("❌ Lỗi khởi tạo:", e);
        showToast("Lỗi khởi tạo. Đang tải thời tiết mặc định (Hà Nội)...", true);
        setTimeout(() => hideToast(), 3000);
        await searchCity("Hanoi");
    }
}

// ---------- Start ----------
window.onload = init;