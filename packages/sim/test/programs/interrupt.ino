// Counts the falling edges on pin 2 with an interrupt, prints the count when it changes, and flips pin 12 on every edge.
volatile unsigned int edges = 0;

void count() {
  edges++;
  digitalWrite(12, !digitalRead(12));
}

void setup() {
  pinMode(2, INPUT);
  pinMode(12, OUTPUT);
  Serial.begin(115200);
  attachInterrupt(digitalPinToInterrupt(2), count, FALLING);
}

void loop() {
  static unsigned int shown = 0;
  noInterrupts();
  unsigned int now = edges;
  interrupts();
  if (now != shown) {
    shown = now;
    Serial.println(now);
  }
}
