enum { CblasRowMajor = 101, CblasNoTrans = 111, CblasTrans = 112 };
extern "C" void scipy_cblas_sgemm(int, int, int, int, int, int, float,
                                  const float *, int, const float *, int, float,
                                  float *, int);
extern "C" void scipy_cblas_sgemv(int, int, int, int, float, const float *, int,
                                  const float *, int, float, float *, int);
#define cblas_sgemm scipy_cblas_sgemm
#define cblas_sgemv scipy_cblas_sgemv
