// Pin 7 high and pin 6 low, for good: to measure what a pin gives and takes.
void setup() {
  pinMode(7, OUTPUT);
  pinMode(6, OUTPUT);
  digitalWrite(7, HIGH);
  digitalWrite(6, LOW);
}

void loop() {}
