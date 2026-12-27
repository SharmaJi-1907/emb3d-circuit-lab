// A second tab: the build joins it to the first.
void blink(int times) {
  bool lit = times > 0;
  digitalWrite(LED, lit);
  delay(10);
}
