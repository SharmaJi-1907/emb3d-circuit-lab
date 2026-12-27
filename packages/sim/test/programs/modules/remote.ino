// Prints the buttons of an infrared remote (NEC code) on 2, and with each one what a DHT11 on 4 and a motion sensor on
// 6 say.
const byte IR = 2, DHT = 4, PIR = 6;

unsigned long nec() {
  // The gap of 4.5 ms after the long burst, then 32 gaps: a short one is a 0 and a long one a 1.
  unsigned long code = 0;
  if (pulseIn(IR, HIGH, 20000) < 3500) return 0;
  for (byte i = 0; i < 32; i++) {
    unsigned long gap = pulseIn(IR, HIGH, 5000);
    if (!gap) return 0;
    code = code >> 1 | (gap > 1000 ? 0x80000000UL : 0);
  }
  return code;
}

void setup() {
  Serial.begin(115200);
}
void loop() {
  if (digitalRead(IR)) return;
  unsigned long code = nec();
  if (!code) return;
  Serial.print("key ");
  Serial.println(code >> 16 & 255);
  byte data[5] = {0};
  pinMode(DHT, OUTPUT);
  digitalWrite(DHT, LOW);
  delay(20);
  pinMode(DHT, INPUT_PULLUP);
  pulseIn(DHT, HIGH, 1000);
  for (byte i = 0; i < 40; i++) data[i / 8] = data[i / 8] << 1 | (pulseIn(DHT, HIGH, 1000) > 48);
  Serial.print("damp ");
  Serial.println(data[0]);
  Serial.print("warm ");
  Serial.println(data[2]);
  Serial.print("motion ");
  Serial.println(digitalRead(PIR));
}
