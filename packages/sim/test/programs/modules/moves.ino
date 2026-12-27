// A servo on 9 goes to 30 degrees and then to 90, a stepper on 2 to 5 turns an eighth of a turn, a relay on 6 closes,
// a buzzer on 8 plays an A as it turns, and an L293D on 10, 11 and 12 turns a motor backwards.
const byte SERVO = 9, RELAY = 6, BUZZER = 8;

void servo(int degrees, int times) {
  while (times--) {
    digitalWrite(SERVO, HIGH);
    delayMicroseconds(544 + degrees * 1856L / 180);
    digitalWrite(SERVO, LOW);
    delay(18);
  }
}

void setup() {
  for (byte pin = 2; pin <= 12; pin++) pinMode(pin, OUTPUT);
  digitalWrite(11, LOW);
  digitalWrite(12, HIGH);
  digitalWrite(10, HIGH);
  servo(30, 25);
  servo(90, 25);
  digitalWrite(RELAY, HIGH);
  tone(BUZZER, 440);
  for (int i = 0; i < 256; i++) {
    // Two coils at a time.
    static const byte STEPS[] = {B0011, B0110, B1100, B1001};
    for (byte c = 0; c < 4; c++) digitalWrite(2 + c, (STEPS[i & 3] >> c) & 1);
    delay(3);
  }
  noTone(BUZZER);
}
void loop() {}
