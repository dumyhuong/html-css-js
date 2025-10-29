
// --- Các phần tử giao diện ---
const locationEl = document.getElementById("location");
const tempEl = document.getElementById("temperature");
const humidityEl = document.getElementById("humidity");
const windEl = document.getElementById("wind");
const cloudEl = document.getElementById("cloud");
const rainEl = document.getElementById("rain");
const hourlyContainer = document.getElementById("hourly-container");
const ctx = document.getElementById("weatherChart").getContext("2d");

let weatherChart;
let selectedMetric = "temperature"; // mặc định
let lastWeatherData = null;
let isLoading = false;

// --- Map tên dữ liệu ---
const hourlyKeyMap = {
    temperature: "temperature_2m",
    humidity: "relativehumidity_2m",
    wind: "windspeed_10m",
    cloud: "cloudcover",
    rain: "precipitation",
};

// ===================== ⚙️ QUẢN LÝ TRẠNG THÁI =====================
function setLoading(loading) {
    isLoading = loading;
    const elements = [tempEl, humidityEl, windEl, cloudEl, rainEl];
    elements.forEach(el => {
        el.textContent = loading ? "⏳ Đang tải..." : "";
        el.classList.toggle("loading", loading);
    });
    document.querySelectorAll("button[data-metric]").forEach(btn => {
        btn.disabled = loading;
        btn.classList.toggle("opacity-50", loading);
    });
}

// ===================== 📍 XỬ LÝ VỊ TRÍ NGƯỜI DÙNG =====================
function getUserLocation() {
    return new Promise((resolve) => {
        if (!navigator.geolocation) {
            console.warn("❌ Trình duyệt không hỗ trợ định vị");
            resolve({ lat: 21.0285, lon: 105.8542, fallback: true });
        } else {
            navigator.geolocation.getCurrentPosition(
                (pos) => {
                    const lat = pos.coords.latitude;
                    const lon = pos.coords.longitude;
                    console.log("📍 Vị trí người dùng:", lat, lon);
                    resolve({ lat, lon, fallback: false });
                },
                (err) => {
                    console.warn("⚠️ Không thể lấy vị trí:", err.message);
                    resolve({ lat: 21.0285, lon: 105.8542, fallback: true });
                }
            );
        }
    });
}

// ===================== 🌦️ LẤY DỮ LIỆU VÀ HIỂN THỊ =====================
async function updateWeather(lat, lon) {
    setLoading(true);
    lastWeatherData = null;

    try {
        const hourlyParams = Object.values(hourlyKeyMap).join(",");
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=${hourlyParams}&current_weather=true&timezone=auto`;

        console.log("🌐 Gọi API:", url);
        const res = await fetch(url);
        if (!res.ok) throw new Error(`API lỗi: ${res.status}`);
        const data = await res.json();

        console.log("✅ Dữ liệu:", data);

        locationEl.textContent = `📍 Vĩ độ: ${lat.toFixed(2)}, Kinh độ: ${lon.toFixed(2)}`;

        const times = data.hourly?.time || [];
        if (times.length === 0) throw new Error("Không có dữ liệu thời tiết");

        // Tìm giờ gần nhất
        const currentIndex = times.reduce((best, t, i) => {
            const diff = Math.abs(new Date(t).getTime() - Date.now());
            const bestDiff = Math.abs(new Date(times[best]).getTime() - Date.now());
            return diff < bestDiff ? i : best;
        }, 0);

        const tempVal = data.current_weather?.temperature ?? data.hourly[hourlyKeyMap.temperature]?.[currentIndex];
        const humidityVal = data.hourly[hourlyKeyMap.humidity]?.[currentIndex];
        const windVal = data.current_weather?.windspeed ?? data.hourly[hourlyKeyMap.wind]?.[currentIndex];
        const cloudVal = data.hourly[hourlyKeyMap.cloud]?.[currentIndex];
        const rainVal = data.hourly[hourlyKeyMap.rain]?.[currentIndex] ?? 0;

        tempEl.textContent = `🌡 ${tempVal?.toFixed(1) ?? "--"}°C`;
        humidityEl.textContent = `💧 ${Math.round(humidityVal ?? 0)}%`;
        windEl.textContent = `💨 ${windVal?.toFixed(1) ?? "--"} km/h`;
        cloudEl.textContent = `☁️ ${Math.round(cloudVal ?? 0)}%`;
        rainEl.textContent = `🌧 ${rainVal.toFixed(1)} mm`;

        lastWeatherData = data;
        displayHourly(data);
        drawChart(data);
        updateButtonStates();
    } catch (err) {
        console.error("❌ Lỗi:", err);
        locationEl.textContent = `Không thể tải dữ liệu thời tiết: ${err.message}`;
    } finally {
        setLoading(false);
    }
}

// ===================== 🕒 HIỂN THỊ THEO GIỜ =====================
function displayHourly(data) {
    hourlyContainer.innerHTML = "";
    const times = data.hourly?.time?.slice(0, 12) || [];
    const key = hourlyKeyMap[selectedMetric];
    const values = data.hourly[key] || [];

    times.forEach((time, i) => {
        const hour = new Date(time).getHours();
        const value = values[i];
        const card = document.createElement("div");
        card.className = "hour-card";
        card.innerHTML = `
            <div class="text-sm font-medium">${hour}h</div>
            <div class="font-bold text-blue-600">${formatValue(value, selectedMetric)}</div>
        `;
        hourlyContainer.appendChild(card);
    });
}

function formatValue(value, metric) {
    if (value == null) return "--";
    switch (metric) {
        case "temperature": return `${value.toFixed(1)}°C`;
        case "humidity":
        case "cloud": return `${Math.round(value)}%`;
        case "wind": return `${value.toFixed(1)} km/h`;
        case "rain": return `${value.toFixed(1)} mm`;
        default: return value;
    }
}

// ===================== 📊 VẼ BIỂU ĐỒ =====================
function drawChart(data) {
    const labels = data.hourly.time.slice(0, 12).map(t => new Date(t).getHours() + "h");
    const key = hourlyKeyMap[selectedMetric];
    const dataset = data.hourly[key]?.slice(0, 12) || [];

    if (weatherChart) weatherChart.destroy();

    weatherChart = new Chart(ctx, {
        type: "line",
        data: {
            labels,
            datasets: [{
                label: getMetricLabel(selectedMetric),
                data: dataset,
                borderColor: "#3b82f6",
                backgroundColor: "rgba(59,130,246,0.3)",
                fill: true,
                tension: 0.3,
            }],
        },
        options: {
            responsive: true,
            scales: { y: { beginAtZero: true } },
        },
    });
}

function getMetricLabel(metric) {
    switch (metric) {
        case "temperature": return "Nhiệt độ (°C)";
        case "humidity": return "Độ ẩm (%)";
        case "wind": return "Gió (km/h)";
        case "cloud": return "Mây (%)";
        case "rain": return "Mưa (mm)";
        default: return "";
    }
}

// ===================== 🔘 NÚT CHỌN =====================
function setupButtons() {
    const metrics = [
        { key: "temperature", label: "🌡 Nhiệt độ" },
        { key: "humidity", label: "💧 Độ ẩm" },
        { key: "wind", label: "💨 Gió" },
        { key: "cloud", label: "☁️ Mây" },
        { key: "rain", label: "🌧 Mưa" },
    ];

    const container = document.createElement("div");
    container.className = "flex flex-wrap justify-center gap-3 mb-6";

    metrics.forEach(m => {
        const btn = document.createElement("button");
        btn.textContent = m.label;
        btn.dataset.metric = m.key;
        btn.className = getButtonClass(m.key === selectedMetric);
        btn.onclick = () => {
            if (isLoading) return;
            selectedMetric = m.key;
            if (lastWeatherData) {
                displayHourly(lastWeatherData);
                drawChart(lastWeatherData);
                updateButtonStates();
            }
        };
        container.appendChild(btn);
    });

    document.getElementById("weather").insertBefore(container, hourlyContainer);
}

function getButtonClass(isSelected) {
    const base = "font-medium px-4 py-2 rounded-lg transition";
    const active = "bg-blue-600 text-white hover:bg-blue-700 active:scale-95";
    const inactive = "bg-gray-100 text-blue-600 hover:bg-gray-200 active:scale-95";
    return `${base} ${isSelected ? active : inactive}`;
}

function updateButtonStates() {
    document.querySelectorAll("button[data-metric]").forEach(btn => {
        const isSelected = btn.dataset.metric === selectedMetric;
        btn.className = getButtonClass(isSelected);
        btn.disabled = false;
    });
}

// ===================== 🚀 KHỞI ĐỘNG =====================
async function initWeatherApp() {
    setupButtons();
    const { lat, lon, fallback } = await getUserLocation();
    if (fallback) locationEl.textContent = "📍 Không lấy được vị trí — dùng mặc định: Hà Nội";
    await updateWeather(lat, lon);
}

initWeatherApp();
