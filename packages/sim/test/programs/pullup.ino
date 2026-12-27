// Pin 12 is high while the button from pin 2 to ground is held down.
void setup() {
  pinMode(2, INPUT_PULLUP);
  pinMode(12, OUTPUT);
}

void loop() {
  digitalWrite(12, digitalRead(2) == LOW ? HIGH : LOW);
}
