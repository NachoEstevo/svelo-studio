// Each proof gets its own disposable worker and Wasm instance.
#include <lcms2.h>
#include <stdlib.h>

// sRGB 8-bit -> printer -> sRGB. Match the offline ImageCms reference.
int proof(const unsigned char *icc, unsigned length, const unsigned char *rgb,
          unsigned char *rgba, unsigned count, int intent, int bpc, int paper, int monitor) {
    cmsHPROFILE output = cmsOpenProfileFromMem(icc, length);
    if (!output || cmsGetDeviceClass(output) != (monitor ? cmsSigDisplayClass : cmsSigOutputClass)) return 1;
    cmsHPROFILE display = cmsCreate_sRGBProfile();
    if (!display) return 2;
    int flags = cmsFLAGS_SOFTPROOFING | (bpc ? cmsFLAGS_BLACKPOINTCOMPENSATION : 0);
    int back = paper ? INTENT_ABSOLUTE_COLORIMETRIC : INTENT_RELATIVE_COLORIMETRIC;
    cmsHTRANSFORM simulation = cmsCreateProofingTransform(display, TYPE_RGB_8, display, TYPE_RGB_8,
                                                          output, intent, back, flags);
    if (!simulation) return 3;
    unsigned char *temp = malloc(3 * count);
    if (!temp) return 2;
    cmsDoTransform(simulation, rgb, temp, count);
    cmsDeleteTransform(simulation);
    for (unsigned n = 0; n < count; n++)
        for (unsigned j = 0; j < 3; j++) rgba[4*n+j] = temp[3*n+j];

    // Two alarm colors distinguish gamut warnings from a real color with the same RGB.
    cmsHTRANSFORM gamut = cmsCreateProofingTransform(display, TYPE_RGB_8, display, TYPE_RGB_8,
        output, intent, back, flags | cmsFLAGS_GAMUTCHECK | cmsFLAGS_NOCACHE);
    if (!gamut) return 4;
    cmsUInt16Number alarm[cmsMAXCHANNELS] = {65535,0,65535};
    cmsSetAlarmCodes(alarm);
    cmsDoTransform(gamut, rgb, temp, count);
    for (unsigned n = 0; n < count; n++)
        rgba[4*n+3] = temp[3*n] == 255 && !temp[3*n+1] && temp[3*n+2] == 255 ? (monitor ? 85 : 170) : 0;
    alarm[0] = alarm[2] = 0;
    alarm[1] = 65535;
    cmsSetAlarmCodes(alarm);
    cmsDoTransform(gamut, rgb, temp, count);
    for (unsigned n = 0; n < count; n++)
        if (temp[3*n] || temp[3*n+1] != 255 || temp[3*n+2]) rgba[4*n+3] = 0;

    free(temp);
    cmsDeleteTransform(gamut);
    cmsCloseProfile(output);
    cmsCloseProfile(display);
    return 0;
}
