struct Reading {
  int raw;
  float volts;
};
int twice(int value);
Reading average(const Reading &before, int now);
