# SWEREF 99 TM <-> WGS84 (Lantmäteriet's Gauss-Krüger formulas, GRS80).
import math
A = 6378137.0
F = 1 / 298.257222101
LON0 = math.radians(15.0)
K0 = 0.9996
FN, FE = 0.0, 500000.0
E2 = F * (2 - F)
N_ = F / (2 - F)
AHAT = A / (1 + N_) * (1 + N_ ** 2 / 4 + N_ ** 4 / 64)

def to_sweref(lat, lon):
    phi, lam = math.radians(lat), math.radians(lon)
    a_ = E2; b_ = (5 * E2 ** 2 - E2 ** 3) / 6; c_ = (104 * E2 ** 3 - 45 * E2 ** 4) / 120; d_ = (1237 * E2 ** 4) / 1260
    b1 = N_ / 2 - 2 * N_ ** 2 / 3 + 5 * N_ ** 3 / 16 + 41 * N_ ** 4 / 180
    b2 = 13 * N_ ** 2 / 48 - 3 * N_ ** 3 / 5 + 557 * N_ ** 4 / 1440
    b3 = 61 * N_ ** 3 / 240 - 103 * N_ ** 4 / 140
    b4 = 49561 * N_ ** 4 / 161280
    s = math.sin(phi)
    phis = phi - s * math.cos(phi) * (a_ + b_ * s ** 2 + c_ * s ** 4 + d_ * s ** 6)
    dl = lam - LON0
    xip = math.atan2(math.tan(phis), math.cos(dl))
    etap = math.atanh(math.cos(phis) * math.sin(dl))
    x = K0 * AHAT * (xip + b1 * math.sin(2 * xip) * math.cosh(2 * etap) + b2 * math.sin(4 * xip) * math.cosh(4 * etap)
                     + b3 * math.sin(6 * xip) * math.cosh(6 * etap) + b4 * math.sin(8 * xip) * math.cosh(8 * etap)) + FN
    y = K0 * AHAT * (etap + b1 * math.cos(2 * xip) * math.sinh(2 * etap) + b2 * math.cos(4 * xip) * math.sinh(4 * etap)
                     + b3 * math.cos(6 * xip) * math.sinh(6 * etap) + b4 * math.cos(8 * xip) * math.sinh(8 * etap)) + FE
    return x, y   # N, E

def to_wgs(N, E):
    d1 = N_ / 2 - 2 * N_ ** 2 / 3 + 37 * N_ ** 3 / 96 - N_ ** 4 / 360
    d2 = N_ ** 2 / 48 + N_ ** 3 / 15 - 437 * N_ ** 4 / 1440
    d3 = 17 * N_ ** 3 / 480 - 37 * N_ ** 4 / 840
    d4 = 4397 * N_ ** 4 / 161280
    xi = (N - FN) / (K0 * AHAT)
    eta = (E - FE) / (K0 * AHAT)
    xip = xi - d1 * math.sin(2 * xi) * math.cosh(2 * eta) - d2 * math.sin(4 * xi) * math.cosh(4 * eta) - d3 * math.sin(6 * xi) * math.cosh(6 * eta) - d4 * math.sin(8 * xi) * math.cosh(8 * eta)
    etap = eta - d1 * math.cos(2 * xi) * math.sinh(2 * eta) - d2 * math.cos(4 * xi) * math.sinh(4 * eta) - d3 * math.cos(6 * xi) * math.sinh(6 * eta) - d4 * math.cos(8 * xi) * math.sinh(8 * eta)
    phis = math.asin(math.sin(xip) / math.cosh(etap))
    dl = math.atan2(math.sinh(etap), math.cos(xip))
    As = E2 + E2 ** 2 + E2 ** 3 + E2 ** 4
    Bs = -(7 * E2 ** 2 + 17 * E2 ** 3 + 30 * E2 ** 4) / 6
    Cs = (224 * E2 ** 3 + 889 * E2 ** 4) / 120
    Ds = -(4279 * E2 ** 4) / 1260
    s = math.sin(phis)
    phi = phis + s * math.cos(phis) * (As + Bs * s ** 2 + Cs * s ** 4 + Ds * s ** 6)
    return math.degrees(phi), math.degrees(LON0 + dl)
