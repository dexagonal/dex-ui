#pragma once
#ifdef __cplusplus
extern "C" {
#endif
char *dex_panels_call(const char *request);
void dex_panels_free(char *response);
#ifdef __cplusplus
}
#endif
