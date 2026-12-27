// Sends back every character it gets, letters in capitals.
void setup() {
  Serial.begin(9600);
  Serial.println("ready");
}

void loop() {
  while (Serial.available() > 0) {
    char c = Serial.read();
    if (c >= 'a' && c <= 'z') c -= 32;
    Serial.write(c);
  }
}
