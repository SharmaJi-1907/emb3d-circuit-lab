// For the Nano: prints the reading of A7, a pin that the Uno does not have, every 20 ms.
void setup() {
  Serial.begin(9600);
}

void loop() {
  Serial.println(analogRead(A7));
  delay(20);
}
