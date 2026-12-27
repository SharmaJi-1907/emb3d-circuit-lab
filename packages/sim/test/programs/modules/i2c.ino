// Everything on the two wires of I2C, worked with Wire only.
#include <Wire.h>

void put(byte address, byte reg, byte value) {
  Wire.beginTransmission(address);
  Wire.write(reg);
  Wire.write(value);
  Wire.endTransmission();
}
void ask(byte address, byte reg, byte count) {
  Wire.beginTransmission(address);
  Wire.write(reg);
  Wire.endTransmission();
  Wire.requestFrom(address, count);
}

// The LCD with a PCF8574: P0 RS, P2 E, P3 the light, P4 to P7 the data.
const byte LCD = 0x27;
void half(byte bits) {
  Wire.beginTransmission(LCD);
  Wire.write(bits | 0x08 | 0x04);
  Wire.write(bits | 0x08);
  Wire.endTransmission();
}
void lcd(byte value, byte letter) {
  half((value & 0xf0) | letter);
  half((value << 4) | letter);
}
void lcdPrint(const char *text) {
  while (*text) lcd(*text++, 1);
}

// The OLED: a filled block, columns 10 to 19 and rows 8 to 15.
const byte OLED = 0x3c;
void oled() {
  static const byte start[] = {0xae, 0x20, 0x00, 0x8d, 0x14, 0xa1, 0xc8, 0x81, 0xff, 0xaf};
  for (byte c : start) put(OLED, 0x00, c);
  for (byte page = 0; page < 8; page++)
    for (byte x = 0; x < 128; x += 16) {
      Wire.beginTransmission(OLED);
      Wire.write(0x40);
      for (byte i = 0; i < 16; i++) Wire.write(page == 1 && x + i >= 10 && x + i < 20 ? 0xff : 0x00);
      Wire.endTransmission();
    }
}

void setup() {
  Serial.begin(115200);
  Wire.begin();
  Wire.setClock(400000);
  for (byte a = 1; a < 127; a++) {
    Wire.beginTransmission(a);
    if (Wire.endTransmission() == 0) {
      Serial.print("at ");
      Serial.println(a, HEX);
    }
  }
  delay(50);
  half(0x30);
  delay(5);
  half(0x30);
  half(0x30);
  half(0x20);
  lcd(0x28, 0);
  lcd(0x0c, 0);
  lcd(0x01, 0);
  delay(2);
  lcdPrint("Two wires");
  oled();
  put(0x69, 0x6b, 0x00);  // Wakes the MPU-6050. The clock is at 0x68, so this one has its AD0 high.
  put(0x76, 0xf4, 0x27);
  delay(20);
}
void loop() {
  ask(0x69, 0x3b, 6);
  for (byte i = 0; i < 3; i++) {
    int v = Wire.read() << 8;
    v |= Wire.read();
    Serial.print(i ? "," : "g ");
    Serial.print(v);
  }
  Serial.println();
  ask(0x76, 0xd0, 1);
  Serial.print("bme ");
  Serial.println(Wire.read(), HEX);
  ask(0x68, 0x00, 7);
  Serial.print("rtc");
  for (byte i = 0; i < 7; i++) {
    Serial.print(' ');
    Serial.print(Wire.read(), HEX);
  }
  Serial.println();
  delay(200);
}
