#include <thread>
#ifdef __APPLE__
#include <Accelerate/Accelerate.h>
#else
#include <cblas.h>
#endif
#include <algorithm>
#include <cassert>
#include <cmath>
#include <vector>
using V = std::vector<float>;
void act(V &x, float slope = 0.1f) {
  for (auto &a : x)
    a = a >= 0 ? a : a * slope;
}
void conv(V &x, V &y, const float *&w, int n, int c, int k, int dil) {
  int count = n * c;
  act(x);
  y.resize(count);
  const float *b = w + c * c * k;
  for (int i = 0; i < n; ++i)
    std::copy(b, b + c, y.data() + i * c);
  if (dil == 1) {
    for (int j = 0; j < k; j++) {
      int rows = (n - j) / k;
      if (rows > 0)
        cblas_sgemm(CblasRowMajor, CblasNoTrans, CblasNoTrans, rows, c, c * k,
                    1.f, x.data() + j * c, k * c, w, c, 1.f,
                    y.data() + (k / 2 + j) * c, k * c);
    }
    for (int ii = 0; ii < k - 1; ii++) {
      int i = ii < k / 2 ? ii : n - 1 - (ii - k / 2);
      int t = std::max(0, k / 2 - i), r = std::min(k, n - i + k / 2);
      cblas_sgemv(CblasRowMajor, CblasTrans, (r - t) * c, c, 1.f, w + t * c * c,
                  c, x.data() + (i + t - k / 2) * c, 1, 1.f, y.data() + i * c,
                  1);
    }
    w += k * c * c + c;
    return;
  }
  for (int j = 0; j < k; j++) {
    int shift = (j - k / 2) * dil;
    int i = std::max(0, -shift);
    cblas_sgemm(CblasRowMajor, CblasNoTrans, CblasNoTrans, n - std::abs(shift),
                c, c, 1.f, x.data() + (i + shift) * c, c, w, c, 1.f,
                y.data() + i * c, c);
    w += c * c;
  }
  w += c;
}
extern "C" int synth(int n, const float *const *a, const float *weights,
                     int bytes, float *out) {
  if (n < 12)
    return -1;
  auto w = weights;
  V x(a[0], a[0] + 512 * n), y, z, sum, tmp;
  for (int l = 0; l < 4; l++) {
    int c = 256 >> l, u = l < 2 ? 10 : 2, k = l < 2 ? 16 : 4;
    act(x);
    y.resize(n * u * c);
    auto b = w + k * 2 * c * c;
    for (int i = 0; i < n * u; i++)
      for (int j = 0; j < c; j++)
        y[i * c + j] = a[l + 1][i * c + j] + b[j];
    for (int j = 0; j < k; j++) {
      int off = j - (k - u) / 2;
      int t = off < 0, r = off >= u;
      cblas_sgemm(CblasRowMajor, CblasNoTrans, CblasTrans, n - t - r, c, 2 * c,
                  1.f, x.data() + t * 2 * c, 2 * c, w, 2 * c, 1.f,
                  y.data() + (t * u + off) * c, u * c);
      w += 2 * c * c;
    }
    w += c;
    n *= u;
    sum.assign(n * c, 0);
    auto branch = [&](int ks, const float *&w, V &z, V &x, V &tmp, V &sum) {
      z = y;
      for (int d : {1, 3, 5}) {
        x = z;
        conv(x, tmp, w, n, c, ks, d);
        conv(tmp, x, w, n, c, ks, 1);
        for (int i = 0; i < n * c; i++)
          z[i] += x[i];
      }
      for (int i = 0; i < n * c; i++)
        sum[i] += z[i];
    };
    auto w2 = w + 6 * (10 * c * c + 2 * c);
    V extra(n * c);
    auto heavy = [&]() {
      V x2, z2, tmp2;
      branch(11, w2, z2, x2, tmp2, extra);
    };
    std::thread th(heavy);
    branch(3, w, z, x, tmp, sum);
    branch(7, w, z, x, tmp, sum);
    th.join();
    w = w2;
    for (int i = 0; i < n * c; i++)
      sum[i] += extra[i];
    x.swap(sum);
    for (auto &v : x)
      v /= 3;
  }
  if ((w + 7 * 32 - weights) * 4 != bytes)
    return -2;
  act(x, .01f);
  for (int i = 0; i < n; i++) {
    float s = 0;
    for (int j = 0; j < 7; j++) {
      int q = i + j - 3;
      if (q < 0 || q >= n)
        continue;
      for (int b = 0; b < 32; b++)
        s += x[q * 32 + b] * w[j * 32 + b];
    }
    out[i] = std::tanh(s);
  }
  return 0;
}
