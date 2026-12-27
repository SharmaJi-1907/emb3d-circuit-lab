// Reads one sensor after the other and prints what it finds, without libraries.
const byte TRIG = 2, ECHO = 3, DHT = 4, WIRE = 5, PIR = 6, STICK = 7;
const byte ROWS[] = {8, 9}, COLS[] = {10, 11};

// Humidity and temperature of a DHT22, in tenths.
bool dht(int &damp, int &warm) {
  byte data[5] = {0};
  pinMode(DHT, OUTPUT);
  digitalWrite(DHT, LOW);
  delay(2);
  pinMode(DHT, INPUT_PULLUP);
  if (!pulseIn(DHT, HIGH, 1000)) return false;
  for (byte i = 0; i < 40; i++) data[i / 8] = (data[i / 8] << 1) | (pulseIn(DHT, HIGH, 1000) > 48);
  damp = data[0] << 8 | data[1];
  warm = data[2] << 8 | data[3];
  return byte(data[0] + data[1] + data[2] + data[3]) == data[4];
}

bool reset() {
  digitalWrite(WIRE, LOW);
  pinMode(WIRE, OUTPUT);
  delayMicroseconds(500);
  pinMode(WIRE, INPUT);
  delayMicroseconds(70);
  bool here = !digitalRead(WIRE);
  delayMicroseconds(430);
  return here;
}
void put(byte value) {
  for (byte i = 0; i < 8; i++, value >>= 1) {
    noInterrupts();
    pinMode(WIRE, OUTPUT);
    delayMicroseconds(value & 1 ? 6 : 65);
    pinMode(WIRE, INPUT);
    interrupts();
    delayMicroseconds(value & 1 ? 65 : 6);
  }
}
byte get() {
  byte value = 0;
  for (byte i = 0; i < 8; i++) {
    noInterrupts();
    pinMode(WIRE, OUTPUT);
    delayMicroseconds(3);
    pinMode(WIRE, INPUT);
    delayMicroseconds(8);
    value |= digitalRead(WIRE) << i;
    interrupts();
    delayMicroseconds(55);
  }
  return value;
}

void say(const char *name, long value) {
  Serial.print(name);
  Serial.print(' ');
  Serial.println(value);
}

void setup() {
  Serial.begin(115200);
  pinMode(TRIG, OUTPUT);
  pinMode(STICK, INPUT_PULLUP);
  for (byte pin : ROWS) pinMode(pin, OUTPUT);
  for (byte pin : COLS) pinMode(pin, INPUT_PULLUP);
}
void loop() {
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  say("echo", pulseIn(ECHO, HIGH, 40000));
  int damp = 0, warm = 0;
  if (dht(damp, warm)) {
    say("damp", damp);
    say("warm", warm);
  }
  if (reset()) {
    put(0xcc);
    put(0x44);
    delay(750);
    reset();
    put(0xcc);
    put(0xbe);
    int low = get();
    say("wire", (get() << 8 | low) * 10L / 16);
  }
  say("a0", analogRead(A0));
  say("a1", analogRead(A1));
  say("a2", analogRead(A2));
  say("a3", analogRead(A3));
  say("pir", digitalRead(PIR));
  say("stick", digitalRead(STICK));
  for (byte r = 0; r < 2; r++) {
    digitalWrite(ROWS[r], LOW);
    digitalWrite(ROWS[1 - r], HIGH);
    for (byte c = 0; c < 2; c++)
      if (!digitalRead(COLS[c])) say("key", 10 * (r + 1) + c + 1);
  }
  delay(500);
}
