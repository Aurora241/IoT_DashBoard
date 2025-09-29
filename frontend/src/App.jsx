import React, { useState, useEffect, useCallback } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { Thermometer, Droplets, Wifi, WifiOff, Lightbulb, Power, Activity } from 'lucide-react';

// WebSocket connection
let ws = null;

export default function IoTDashboard() {
  const [devices, setDevices] = useState([]);
  const [selectedDevice, setSelectedDevice] = useState(null);
  const [chartData, setChartData] = useState([]);
  const [wsConnected, setWsConnected] = useState(false);

  // Kết nối WebSocket
  const connectWebSocket = useCallback(() => {
    const WS_URL = 'ws://localhost:3001';
    
    ws = new WebSocket(WS_URL);
    
    ws.onopen = () => {
      console.log('[WS] Connected to server');
      setWsConnected(true);
    };
    
    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        handleWebSocketMessage(message);
      } catch (error) {
        console.error('[WS] Parse error:', error);
      }
    };
    
    ws.onclose = () => {
      console.log('[WS] Disconnected');
      setWsConnected(false);
      setTimeout(connectWebSocket, 3000);
    };
    
    ws.onerror = (error) => {
      console.error('[WS] Error:', error);
    };
  }, []);

  // Xử lý tin nhắn từ server
  const handleWebSocketMessage = (message) => {
    switch (message.type) {
      case 'init':
        setDevices(message.devices);
        if (message.devices.length > 0) {
          setSelectedDevice(message.devices[0]);
        }
        break;
        
      case 'sensor_update':
        setDevices(prev => prev.map(device => {
          if (device.id === message.deviceId) {
            return { ...device, data: message.data, lastSeen: message.timestamp };
          }
          return device;
        }));
        
        if (selectedDevice && selectedDevice.id === message.deviceId) {
          setChartData(prev => {
            const newData = [...prev, {
              time: new Date(message.timestamp).toLocaleTimeString(),
              temperature: message.data.temperature,
              humidity: message.data.humidity
            }];
            return newData.slice(-20);
          });
        }
        break;
        
      case 'device_online':
        setDevices(prev => {
          const exists = prev.find(d => d.id === message.device.id);
          if (exists) {
            return prev.map(d => d.id === message.device.id ? message.device : d);
          }
          return [...prev, message.device];
        });
        break;
        
      case 'device_offline':
        setDevices(prev => prev.map(device => {
          if (device.id === message.deviceId) {
            return { ...device, online: false };
          }
          return device;
        }));
        break;

      case 'alert':
        alert(message.message);
        break;
    }
  };

  const toggleLED = (deviceId, currentStatus) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'control',
        deviceId: deviceId,
        command: {
          action: 'led',
          value: !currentStatus
        }
      }));
    }
  };

  useEffect(() => {
    connectWebSocket();
    
    return () => {
      if (ws) ws.close();
    };
  }, [connectWebSocket]);

  useEffect(() => {
    if (selectedDevice) {
      fetch(`http://localhost:3001/api/devices/${selectedDevice.id}`)
        .then(res => res.json())
        .then(data => {
          if (data.success && data.device.history) {
            const formattedData = data.device.history.map(h => ({
              time: new Date(h.timestamp).toLocaleTimeString(),
              temperature: h.temperature,
              humidity: h.humidity
            }));
            setChartData(formattedData);
          }
        })
        .catch(err => console.error('Fetch error:', err));
    }
  }, [selectedDevice]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 text-white p-6">
      <div className="max-w-7xl mx-auto mb-8">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-bold bg-gradient-to-r from-cyan-400 to-purple-400 bg-clip-text text-transparent">
              IoT Dashboard
            </h1>
            <p className="text-slate-400 mt-2">Real-time monitoring & control system</p>
          </div>
          
          <div className="flex items-center gap-3 bg-slate-800/50 backdrop-blur-sm px-4 py-2 rounded-xl border border-slate-700">
            {wsConnected ? (
              <>
                <Wifi className="w-5 h-5 text-green-400" />
                <span className="text-green-400 font-medium">Connected</span>
              </>
            ) : (
              <>
                <WifiOff className="w-5 h-5 text-red-400" />
                <span className="text-red-400 font-medium">Disconnected</span>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1">
          <div className="bg-slate-800/50 backdrop-blur-sm rounded-2xl border border-slate-700 p-6">
            <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
              <Activity className="w-5 h-5 text-cyan-400" />
              Devices ({devices.length})
            </h2>
            
            <div className="space-y-3">
              {devices.length === 0 ? (
                <p className="text-slate-400 text-center py-8">No devices connected</p>
              ) : (
                devices.map(device => (
                  <div
                    key={device.id}
                    onClick={() => setSelectedDevice(device)}
                    className={`p-4 rounded-xl cursor-pointer transition-all ${
                      selectedDevice?.id === device.id
                        ? 'bg-gradient-to-r from-cyan-500/20 to-purple-500/20 border border-cyan-500/50'
                        : 'bg-slate-700/50 border border-slate-600 hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-medium">{device.name}</span>
                      <div className={`w-2 h-2 rounded-full ${device.online ? 'bg-green-400' : 'bg-red-400'}`} />
                    </div>
                    <p className="text-xs text-slate-400">{device.id}</p>
                    {device.lastSeen && (
                      <p className="text-xs text-slate-500 mt-1">
                        Last seen: {new Date(device.lastSeen).toLocaleTimeString()}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 space-y-6">
          {selectedDevice ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Temperature */}
                <div className="bg-gradient-to-br from-orange-500/20 to-red-500/20 rounded-2xl border border-orange-500/30 p-6">
                  <div className="flex items-center gap-3 mb-2">
                    <Thermometer className="w-6 h-6 text-orange-400" />
                    <span className="text-slate-300">Temperature</span>
                  </div>
                  <div className="text-4xl font-bold text-orange-400">
                    {selectedDevice.data?.temperature?.toFixed(1) || '0.0'}°C
                  </div>
                </div>

                {/* Humidity */}
                <div className="bg-gradient-to-br from-blue-500/20 to-cyan-500/20 rounded-2xl border border-blue-500/30 p-6">
                  <div className="flex items-center gap-3 mb-2">
                    <Droplets className="w-6 h-6 text-blue-400" />
                    <span className="text-slate-300">Humidity</span>
                  </div>
                  <div className="text-4xl font-bold text-blue-400">
                    {selectedDevice.data?.humidity?.toFixed(1) || '0.0'}%
                  </div>
                </div>

                {/* LED Control */}
                <div className="bg-gradient-to-br from-yellow-500/20 to-amber-500/20 rounded-2xl border border-yellow-500/30 p-6">
                  <div className="flex items-center gap-3 mb-2">
                    <Lightbulb className="w-6 h-6 text-yellow-400" />
                    <span className="text-slate-300">LED Status</span>
                  </div>
                  <button
                    onClick={() => toggleLED(selectedDevice.id, selectedDevice.data?.ledStatus)}
                    disabled={!selectedDevice.online}
                    className={`mt-2 w-full py-3 rounded-xl font-semibold transition-all flex items-center justify-center gap-2 ${
                      selectedDevice.data?.ledStatus
                        ? 'bg-yellow-500 text-slate-900 hover:bg-yellow-400'
                        : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                    } disabled:opacity-50 disabled:cursor-not-allowed`}
                  >
                    <Power className="w-5 h-5" />
                    {selectedDevice.data?.ledStatus ? 'Turn OFF' : 'Turn ON'}
                  </button>
                </div>
              </div>

              {/* ⚠️ Cảnh báo vượt ngưỡng */}
              {(selectedDevice.data?.temperature > 30 || selectedDevice.data?.humidity > 80) && (
                <div className="mt-4 p-4 bg-red-600/30 border border-red-500 rounded-xl text-red-300 font-semibold animate-pulse">
                  ⚠️ Cảnh báo: Giá trị cảm biến vượt ngưỡng an toàn!
                </div>
              )}

              {/* Chart */}
              <div className="bg-slate-800/50 backdrop-blur-sm rounded-2xl border border-slate-700 p-6">
                <h3 className="text-xl font-semibold mb-4">Sensor History</h3>
                
                {chartData.length > 0 ? (
                  <ResponsiveContainer width="100%" height={300}>
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                      <XAxis dataKey="time" stroke="#94a3b8" style={{ fontSize: '12px' }} />
                      <YAxis stroke="#94a3b8" style={{ fontSize: '12px' }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#1e293b',
                          border: '1px solid #475569',
                          borderRadius: '8px'
                        }}
                      />
                      <Legend />
                      <Line type="monotone" dataKey="temperature" stroke="#fb923c" strokeWidth={2} name="Temperature (°C)" />
                      <Line type="monotone" dataKey="humidity" stroke="#3b82f6" strokeWidth={2} name="Humidity (%)" />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-64 flex items-center justify-center text-slate-400">
                    No data available yet. Waiting for sensor readings...
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="bg-slate-800/50 backdrop-blur-sm rounded-2xl border border-slate-700 p-12 text-center">
              <Activity className="w-16 h-16 text-slate-600 mx-auto mb-4" />
              <h3 className="text-xl font-semibold text-slate-400 mb-2">No Device Selected</h3>
              <p className="text-slate-500">Select a device from the list to view details</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
