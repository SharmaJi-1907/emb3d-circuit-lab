// A character LCD on six pins, worked without a library: RS 12, E 11, D4 to D7 on 5, 4, 3 and 2.
const byte RS = 12, E = 11, DATA[] = {5, 4, 3, 2};

void half(byte bits) {
  for (byte i = 0; i < 4; i++) digitalWrite(DATA[i], (bits >> i) & 1);
  digitalWrite(E, HIGH);
  delayMicroseconds(1);
  digitalWrite(E, LOW);
  delayMicroseconds(50);
}
void send(byte value, bool letter) {
  digitalWrite(RS, letter);
  half(value >> 4);
  half(value & 15);
}
void print(const char *text) {
  while (*text) send(*text++, true);
}

void setup() {
  pinMode(RS, OUTPUT);
  pinMode(E, OUTPUT);
  for (byte i = 0; i < 4; i++) pinMode(DATA[i], OUTPUT);
  delay(50);
  half(3);
  delay(5);
  half(3);
  half(3);
  half(2);
  send(0x28, false);
  send(0x0c, false);
  send(0x01, false);
  delay(2);
  print("Hello");
  send(0x80 | 0x40, false);
  print("Anu 123");
}
void loop() {}
