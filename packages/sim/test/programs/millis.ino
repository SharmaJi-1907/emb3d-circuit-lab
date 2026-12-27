// Flips pin 8 every 10 ms by the clock, without delay(), and prints the time once every 100 ms.
unsigned long flipAt = 0;
unsigned long printAt = 0;

void setup() {
  pinMode(8, OUTPUT);
  Serial.begin(115200);
}

void loop() {
  unsigned long now = millis();
  if (now - flipAt >= 10) {
    flipAt += 10;
    digitalWrite(8, !digitalRead(8));
  }
  if (now - printAt >= 100) {
    printAt += 100;
    Serial.println(now);
  }
}
