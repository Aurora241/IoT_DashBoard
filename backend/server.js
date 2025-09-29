// backend/server.js
const express = require('express');
const cors = require('cors');
const http = require('http');
const WebSocket = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// Middleware
app.use(cors());
app.use(express.json());

// Dữ liệu thiết bị (lưu trong RAM - có thể thay bằng DB)
let devices = {
  'ESP32-001': {
    id: 'ESP32-001',
    name: 'Living Room Sensor',
    online: false,
    lastSeen: null,
    data: {
      temperature: 0,
      humidity: 0,
      ledStatus: false
    },
    history: [] // Lưu tối đa 50 bản ghi
  }
};

// WebSocket clients (dashboard)
let dashboardClients = [];

// ============================================
// WebSocket Handler
// ============================================
wss.on('connection', (ws, req) => {
  const clientType = req.url.includes('device') ? 'device' : 'dashboard';
  
  console.log(`[WebSocket] ${clientType} connected`);
  
  if (clientType === 'dashboard') {
    dashboardClients.push(ws);
    
    // Gửi dữ liệu hiện tại cho dashboard mới
    ws.send(JSON.stringify({
      type: 'init',
      devices: Object.values(devices)
    }));
  }

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      
      if (clientType === 'device') {
        handleDeviceMessage(data, ws);
      } else {
        handleDashboardMessage(data);
      }
    } catch (error) {
      console.error('[WebSocket] Parse error:', error);
    }
  });

  ws.on('close', () => {
    console.log(`[WebSocket] ${clientType} disconnected`);
    if (clientType === 'dashboard') {
      dashboardClients = dashboardClients.filter(client => client !== ws);
    }
  });
});

// Xử lý tin nhắn từ ESP32
function handleDeviceMessage(data, ws) {
  const { deviceId, type } = data;
  
  if (type === 'register') {
    if (!devices[deviceId]) {
      devices[deviceId] = {
        id: deviceId,
        name: data.name || deviceId,
        online: true,
        lastSeen: new Date().toISOString(),
        data: { temperature: 0, humidity: 0, ledStatus: false },
        history: []
      };
    }
    devices[deviceId].online = true;
    devices[deviceId].ws = ws;
    console.log(`[Device] ${deviceId} registered`);
    
    broadcastToDashboard({
      type: 'device_online',
      device: devices[deviceId]
    });
  }
  
  if (type === 'sensor_data') {
    const device = devices[deviceId];
    if (device) {
      device.data = {
        temperature: data.temperature,
        humidity: data.humidity,
        ledStatus: data.ledStatus
      };
      device.lastSeen = new Date().toISOString();
      
      // Lưu lịch sử
      device.history.push({
        timestamp: device.lastSeen,
        temperature: data.temperature,
        humidity: data.humidity
      });
      
      // Giữ tối đa 50 bản ghi
      if (device.history.length > 50) {
        device.history.shift();
      }
      
      // Phát cho dashboard
      broadcastToDashboard({
        type: 'sensor_update',
        deviceId,
        data: device.data,
        timestamp: device.lastSeen
      });

      // 🚨 Kiểm tra vượt ngưỡng và gửi cảnh báo
      if (data.temperature > 30 || data.humidity > 80) {
        broadcastToDashboard({
          type: 'alert',
          deviceId,
          message: `⚠️ ${device.name} vượt ngưỡng! Temp=${data.temperature}°C, Hum=${data.humidity}%`
        });
      }
    }
  }
}

// Xử lý lệnh từ Dashboard
function handleDashboardMessage(data) {
  const { type, deviceId, command } = data;
  
  if (type === 'control') {
    const device = devices[deviceId];
    if (device && device.ws && device.ws.readyState === WebSocket.OPEN) {
      device.ws.send(JSON.stringify({
        type: 'command',
        command: command // { action: 'led', value: true/false }
      }));
      console.log(`[Control] Sent to ${deviceId}:`, command);
    }
  }
}

// Broadcast tới tất cả dashboard
function broadcastToDashboard(message) {
  dashboardClients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(message));
    }
  });
}

// ============================================
// REST API Endpoints
// ============================================

// Lấy danh sách thiết bị
app.get('/api/devices', (req, res) => {
  res.json({
    success: true,
    devices: Object.values(devices).map(d => ({
      id: d.id,
      name: d.name,
      online: d.online,
      lastSeen: d.lastSeen,
      data: d.data
    }))
  });
});

// Lấy chi tiết thiết bị + lịch sử
app.get('/api/devices/:id', (req, res) => {
  const device = devices[req.params.id];
  if (device) {
    res.json({
      success: true,
      device: {
        id: device.id,
        name: device.name,
        online: device.online,
        lastSeen: device.lastSeen,
        data: device.data,
        history: device.history
      }
    });
  } else {
    res.status(404).json({ success: false, message: 'Device not found' });
  }
});

// Điều khiển thiết bị (REST API - backup cho WebSocket)
app.post('/api/devices/:id/control', (req, res) => {
  const device = devices[req.params.id];
  const { action, value } = req.body;
  
  if (!device) {
    return res.status(404).json({ success: false, message: 'Device not found' });
  }
  
  if (device.ws && device.ws.readyState === WebSocket.OPEN) {
    device.ws.send(JSON.stringify({
      type: 'command',
      command: { action, value }
    }));
    
    res.json({ success: true, message: 'Command sent' });
  } else {
    res.status(503).json({ success: false, message: 'Device offline' });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ============================================
// Start Server
// ============================================
const PORT = process.env.PORT || 3001;

server.listen(PORT, () => {
  console.log(`
╔═══════════════════════════════════════╗
║   IoT Dashboard Server Started        ║
║   HTTP API: http://localhost:${PORT}   ║
║   WebSocket: ws://localhost:${PORT}    ║
╚═══════════════════════════════════════╝
  `);
});

// Kiểm tra thiết bị offline (timeout 30s)
setInterval(() => {
  const now = Date.now();
  Object.values(devices).forEach(device => {
    if (device.lastSeen) {
      const lastSeenTime = new Date(device.lastSeen).getTime();
      if (now - lastSeenTime > 30000 && device.online) {
        device.online = false;
        broadcastToDashboard({
          type: 'device_offline',
          deviceId: device.id
        });
      }
    }
  });
}, 10000); // Kiểm tra mỗi 10s
