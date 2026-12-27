// Prints the reading of A0 (0 to 1023) every 20 ms.
void setup() {
  Serial.begin(9600);
}

void loop() {
  Serial.println(analogRead(A0));
  delay(20);
}
