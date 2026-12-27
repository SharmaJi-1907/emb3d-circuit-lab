// PWM from each of the three timers: pin 5 at 50 %, pin 9 at 25 %, pin 3 at 75 %.
void setup() {
  analogWrite(5, 128);
  analogWrite(9, 64);
  analogWrite(3, 191);
}

void loop() {}
