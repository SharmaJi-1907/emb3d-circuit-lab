* The same numbers as the simulator's own parts (vendor/bredbord/engine).
.model d4148 d(is=2.52e-9 n=1.76314 rs=0.568)
.model d4007 d(is=7.03e-9 n=1.81764 rs=0.034)
.model q3904 npn(is=6.734e-15 bf=150 br=0.737)
.model q3906 pnp(is=1.41e-15 bf=120 br=4.98)
.model irlz44n nmos(level=1 vto=1.7 kp=12 lambda=0.01)
.model irf9540 pmos(level=1 vto=-3 kp=0.714 lambda=0.01)
.model body d(is=1e-12 rs=0.02)
.options tnom=25 reltol=1e-4
.temp 25
