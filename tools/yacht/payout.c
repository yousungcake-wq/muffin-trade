// Yacht (12 categories) optimal solitaire strategy (maximise expected score) + exact final score distribution.
// Rules: Ones..Sixes (sum of that face), upper bonus +35 if upper >= 63,
// Choice (sum), Four of a Kind (sum of all 5 if >=4 same), Full House (sum of all 5 if 3+2, yacht counts),
// Small Straight 15 (4 in a row), Large Straight 30 (5 in a row), Yacht 50.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define NC 12
#define MAXS 400
static int nk = 0;            // keeps (multisets size 0..5)
static int kc[462][6], ksz[462];
static int keyToK[46656];
static int ndice = 0, diceK[252], kToDice[462];
// transitions keep -> dice
static int *tStart, *tD; static double *tP;
// subkeeps of dice
static int *sStart, *sK;
static double p5[252];
static double *V;
static int reach[64][64];
static int ptsTab[NC][252];

static int key(const int *c) { int k = 0, m = 1; for (int i = 0; i < 6; i++) { k += c[i] * m; m *= 6; } return k; }
static void enumk(int i, int left, int *c) {
  if (i == 6) { memcpy(kc[nk], c, sizeof(int) * 6); int s = 0; for (int j = 0; j < 6; j++) s += c[j]; ksz[nk] = s; keyToK[key(c)] = nk; nk++; return; }
  for (int x = 0; x <= left; x++) { c[i] = x; enumk(i + 1, left - x, c); }
  c[i] = 0;
}
static double fact(int n) { double f = 1; for (int i = 2; i <= n; i++) f *= i; return f; }
static double prob(const int *c, int n) { double p = fact(n); for (int i = 0; i < 6; i++) p /= fact(c[i]); for (int i = 0; i < n; i++) p /= 6; return p; }

static int score(int cat, const int *c) {
  int sum = 0, mx = 0; for (int i = 0; i < 6; i++) { sum += c[i] * (i + 1); if (c[i] > mx) mx = c[i]; }
  if (cat < 6) return c[cat] * (cat + 1);
  switch (cat) {
    case 6: return sum;
    case 7: return mx >= 4 ? sum : 0;
    case 8: { int three = 0, two = 0; for (int i = 0; i < 6; i++) { if (c[i] == 3) three = 1; if (c[i] == 2) two = 1; } return (three && two) || mx == 5 ? sum : 0; }
    case 9: { for (int s = 0; s <= 2; s++) if (c[s] && c[s + 1] && c[s + 2] && c[s + 3]) return 15; return 0; }
    case 10: return ((c[0] && c[1] && c[2] && c[3] && c[4]) || (c[1] && c[2] && c[3] && c[4] && c[5])) ? 30 : 0;
    case 11: return mx == 5 ? 50 : 0;
  }
  return 0;
}

// turn evaluation for state; fills S3 (best final value per dice), K1, K2
static double K1[462], K2[462], S1[252], S2[252], S3[252]; static int C3[252];
static double evalTurn(int mask, int up) {
  for (int d = 0; d < ndice; d++) {
    double best = -1; int bc = -1;
    for (int c = 0; c < NC; c++) if (!(mask >> c & 1)) {
      int p = ptsTab[c][d]; int nu = up, b = 0;
      if (c < 6) { nu = up + p; if (nu >= 63) { if (up < 63) b = 35; nu = 63; } }
      double v = p + b + V[((mask | 1 << c) << 6) | nu];
      if (v > best) { best = v; bc = c; }
    }
    S3[d] = best; C3[d] = bc;
  }
  for (int k = 0; k < nk; k++) { double e = 0; for (int t = tStart[k]; t < tStart[k + 1]; t++) e += tP[t] * S3[tD[t]]; K2[k] = e; }
  for (int d = 0; d < ndice; d++) { double b = -1; for (int t = sStart[d]; t < sStart[d + 1]; t++) if (K2[sK[t]] > b) b = K2[sK[t]]; S2[d] = b; }
  for (int k = 0; k < nk; k++) { double e = 0; for (int t = tStart[k]; t < tStart[k + 1]; t++) e += tP[t] * S2[tD[t]]; K1[k] = e; }
  double v = 0;
  for (int d = 0; d < ndice; d++) { double b = -1; for (int t = sStart[d]; t < sStart[d + 1]; t++) if (K1[sK[t]] > b) b = K1[sK[t]]; S1[d] = b; v += p5[d] * b; }
  return v;
}
static int argKeep(double *K, int d) { double b = -1; int bk = -1; for (int t = sStart[d]; t < sStart[d + 1]; t++) if (K[sK[t]] > b) { b = K[sK[t]]; bk = sK[t]; } return bk; }

#include <omp.h>
#define SS 340
static float pay[SS];
static void loadPay(const char *f) { FILE *fp = fopen(f, "r"); int t; double m; float cur = 0; int th[64]; double mu[64]; int n = 0;
  while (fscanf(fp, "%d %lf", &t, &m) == 2) { th[n] = t; mu[n] = m; n++; } fclose(fp);
  for (int s = 0; s < SS; s++) { cur = 0; for (int i = 0; i < n; i++) if (s >= th[i]) cur = mu[i]; pay[s] = cur; } }
static float *W;
static void turn(int mask, int up, float *S3, float *K, float *S2, float *out) {
  for (int d = 0; d < ndice; d++) {
    float *row = S3 + d * SS;
    for (int s = 0; s < SS; s++) row[s] = -1;
    for (int c = 0; c < NC; c++) if (!(mask >> c & 1)) {
      int p = ptsTab[c][d]; int nu = up, b = 0;
      if (c < 6) { nu = up + p; if (nu >= 63) { if (up < 63) b = 35; nu = 63; } }
      float *nx = W + (size_t)(((mask | 1 << c) << 6) | nu) * SS; int add = p + b;
      for (int s = 0; s < SS; s++) { int t = s + add; if (t >= SS) t = SS - 1; float v = nx[t]; if (v > row[s]) row[s] = v; }
    }
  }
  for (int pass = 0; pass < 2; pass++) {
    for (int k = 0; k < nk; k++) { float *kr = K + k * SS; for (int s = 0; s < SS; s++) kr[s] = 0;
      for (int t = tStart[k]; t < tStart[k + 1]; t++) { float pr = tP[t]; float *sr = S3 + tD[t] * SS; for (int s = 0; s < SS; s++) kr[s] += pr * sr[s]; } }
    for (int d = 0; d < ndice; d++) { float *r = S2 + d * SS; for (int s = 0; s < SS; s++) r[s] = -1;
      for (int t = sStart[d]; t < sStart[d + 1]; t++) { float *kr = K + sK[t] * SS; for (int s = 0; s < SS; s++) if (kr[s] > r[s]) r[s] = kr[s]; } }
    memcpy(S3, S2, sizeof(float) * ndice * SS);
  }
  for (int s = 0; s < SS; s++) out[s] = 0;
  for (int d = 0; d < ndice; d++) { float *r = S3 + d * SS; for (int s = 0; s < SS; s++) out[s] += p5[d] * r[s]; }
}
int main(int argc, char **argv) {
  loadPay(argv[1]);
  int c[6] = {0};
  memset(keyToK, -1, sizeof keyToK);
  enumk(0, 5, c);
  for (int k = 0; k < nk; k++) { kToDice[k] = -1; if (ksz[k] == 5) { kToDice[k] = ndice; diceK[ndice++] = k; } }
  // transitions
  tStart = malloc(sizeof(int) * (nk + 1)); tD = malloc(sizeof(int) * 10000); tP = malloc(sizeof(double) * 10000);
  int nt = 0;
  for (int k = 0; k < nk; k++) {
    tStart[k] = nt; int n = 5 - ksz[k];
    for (int o = 0; o < nk; o++) if (ksz[o] == n) {
      int s[6]; for (int i = 0; i < 6; i++) s[i] = kc[k][i] + kc[o][i];
      tD[nt] = kToDice[keyToK[key(s)]]; tP[nt] = prob(kc[o], n); nt++;
    }
  }
  tStart[nk] = nt;
  sStart = malloc(sizeof(int) * (ndice + 1)); sK = malloc(sizeof(int) * 20000); int ns = 0;
  for (int d = 0; d < ndice; d++) {
    sStart[d] = ns; int *dc = kc[diceK[d]];
    for (int k = 0; k < nk; k++) { int ok = 1; for (int i = 0; i < 6; i++) if (kc[k][i] > dc[i]) ok = 0; if (ok) sK[ns++] = k; }
    p5[d] = prob(dc, 5);
    for (int cat = 0; cat < NC; cat++) ptsTab[cat][d] = score(cat, dc);
  }
  sStart[ndice] = ns;
  fprintf(stderr, "keeps %d dice %d trans %d subs %d\n", nk, ndice, nt, ns);
  // reachable upper sums per upper mask
  for (int u = 0; u < 64; u++) {
    int r[64] = {0}; r[0] = 1;
    for (int f = 0; f < 6; f++) if (u >> f & 1) { int nr[64] = {0}; for (int s = 0; s < 64; s++) if (r[s]) for (int x = 0; x <= 5; x++) { int t = s + x * (f + 1); if (t > 63) t = 63; nr[t] = 1; } memcpy(r, nr, sizeof r); }
    memcpy(reach[u], r, sizeof r);
  }
  W = calloc((size_t)4096 * 64 * SS, sizeof(float));
  for (int up = 0; up < 64; up++) for (int s = 0; s < SS; s++) W[(size_t)((4095 << 6) | up) * SS + s] = pay[s];
  for (int mask = 4094; mask >= 0; mask--) {
    #pragma omp parallel
    {
      float *S3 = malloc(sizeof(float) * 252 * SS), *K = malloc(sizeof(float) * 462 * SS), *S2 = malloc(sizeof(float) * 252 * SS);
      #pragma omp for schedule(dynamic)
      for (int up = 0; up < 64; up++) if (reach[mask & 63][up]) turn(mask, up, S3, K, S2, W + (size_t)((mask << 6) | up) * SS);
      free(S3); free(K); free(S2);
    }
    if (mask % 256 == 0) { fprintf(stderr, "mask %d\n", mask); }
  }
  printf("PAYOUT-OPTIMAL RTP %.6f\n", W[0]);
  return 0;
}
