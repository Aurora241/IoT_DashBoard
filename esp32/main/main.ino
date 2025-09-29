#include <WiFi.h>
#include <WebSocketsClient.h>
#include <ArduinoJson.h>
#include "DHT.h"

// ====================== CONFIG ======================
#define WIFI_SSID       "Long"
#define WIFI_PASSWORD   "ductai123"

#define WS_SERVER       "192.168.100.161"  // IP của server chạy Node.js
#define WS_PORT         3001
#define DEVICE_ID       "ESP32-001"
#define DEVICE_NAME     "Living Room Sensor"

#define DHTPIN 4       // GPIO chân cảm biến DHT
#define DHTTYPE DHT22  // DHT11 hoặc DHT22

#define LED_PIN 2      // GPIO điều khiển LED

// Ngưỡng cảnh báo
#define TEMP_THRESHOLD 30.0
#define HUM_THRESHOLD  80.0
// ====================================================

WebSocketsClient webSocket;
DHT dht(DHTPIN, DHTTYPE);
bool ledStatus = false;

unsigned long lastSend = 0;

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, LOW);

  dht.begin();

  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Connecting to WiFi...");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\n✅ WiFi connected");
  Serial.print("IP Address: ");
  Serial.println(WiFi.localIP());

  webSocket.begin(WS_SERVER, WS_PORT, "/device");
  webSocket.onEvent(webSocketEvent);
  webSocket.setReconnectInterval(5000);

  // Gửi gói tin register khi kết nối
  sendRegisterPacket();
}

void loop() {
  webSocket.loop();

  unsigned long now = millis();
  if (now - lastSend > 5000) { // gửi mỗi 5s
    lastSend = now;

    float temperature = dht.readTemperature();
    float humidity = dht.readHumidity();

    if (isnan(temperature) || isnan(humidity)) {
      Serial.println("❌ Failed to read from DHT sensor!");
      return;
    }

    // In dữ liệu ra Serial
    Serial.printf("🌡 Temp: %.1f °C, 💧 Hum: %.1f %%\n", temperature, humidity);

    // 🚨 Cảnh báo vượt ngưỡng
    if (temperature > TEMP_THRESHOLD || humidity > HUM_THRESHOLD) {
      Serial.println("⚠️ CẢNH BÁO: Giá trị cảm biến vượt ngưỡng an toàn!");
    }

    // Gửi dữ liệu sensor về server
    DynamicJsonDocument doc(256);
    doc["type"] = "sensor_data";
    doc["deviceId"] = DEVICE_ID;
    doc["temperature"] = temperature;
    doc["humidity"] = humidity;
    doc["ledStatus"] = ledStatus;

    String jsonString;
    serializeJson(doc, jsonString);
    webSocket.sendTXT(jsonString);
  }
}

// ================== WebSocket Callback ==================
void webSocketEvent(WStype_t type, uint8_t * payload, size_t length) {
  switch(type) {
    case WStype_DISCONNECTED:
      Serial.println("❌ WebSocket disconnected");
      break;
      
    case WStype_CONNECTED:
      Serial.println("✅ WebSocket connected");
      sendRegisterPacket();
      break;

    case WStype_TEXT: {
      String msg = String((char*)payload);
      Serial.print("📩 Received: ");
      Serial.println(msg);

      DynamicJsonDocument doc(256);
      DeserializationError error = deserializeJson(doc, msg);
      if (error) {
        Serial.print("❌ JSON parse failed: ");
        Serial.println(error.c_str());
        return;
      }

      if (doc["type"] == "command") {
        JsonObject cmd = doc["command"];
        String action = cmd["action"];
        bool value = cmd["value"];

        if (action == "led") {
          ledStatus = value;
          digitalWrite(LED_PIN, ledStatus ? HIGH : LOW);
          Serial.printf("💡 LED is now %s\n", ledStatus ? "ON" : "OFF");
        }
      }
      break;
    }

    default:
      break;
  }
}

// ================== Helper ==================
void sendRegisterPacket() {
  DynamicJsonDocument doc(128);
  doc["type"] = "register";
  doc["deviceId"] = DEVICE_ID;
  doc["name"] = DEVICE_NAME;

  String jsonString;
  serializeJson(doc, jsonString);
  webSocket.sendTXT(jsonString);

  Serial.println("📤 Sent register packet");
}
