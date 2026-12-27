#include <Arduino.h>
#include "helper.h"

int twice(int value) {
  int result = value * 2;
  return result;
}

Reading average(const Reading &before, int now) {
  Reading next;
  next.raw = (before.raw + now) / 2;
  next.volts = next.raw * 5.0 / 1023;
  return next;
}
