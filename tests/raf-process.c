// Optional macOS companion to tests/raf-pressure.html. See docs/fuji.md.
#include <errno.h>
#include <libproc.h>
#include <limits.h>
#include <mach/mach_time.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/resource.h>
#include <time.h>
#include <unistd.h>

static volatile sig_atomic_t stopped;

static void stop(int ignored) {
    (void)ignored;
    stopped = 1;
}

int main(int argc, char **argv) {
    char *end = NULL;
    long pid = argc == 2 ? strtol(argv[1], &end, 10) : 0;
    if (pid <= 0 || pid > INT_MAX || *end) {
        fprintf(stderr, "Usage: %s BROWSER_CONTENT_PID\n", argv[0]);
        return 1;
    }
    mach_timebase_info_data_t timebase;
    if (mach_timebase_info(&timebase) != KERN_SUCCESS) {
        fputs("Unable to read the Mach clock.\n", stderr);
        return 1;
    }
    signal(SIGINT, stop);
    const double milliseconds = (double)timebase.numer / timebase.denom / 1e6;
    const double mib = 1048576.;
    unsigned long long processStart = 0;
    puts("epoch_ms,footprint_mib,resident_mib,lifetime_peak_mib,cpu_ms");
    while (!stopped) {
        struct rusage_info_v4 info;
        if (proc_pid_rusage((int)pid, RUSAGE_INFO_V4, (rusage_info_t *)&info)) {
            if (processStart && errno == ESRCH) break;
            perror("proc_pid_rusage");
            return 1;
        }
        if (processStart && processStart != info.ri_proc_start_abstime) break;
        processStart = info.ri_proc_start_abstime;
        printf("%.3f,%.3f,%.3f,%.3f,%.3f\n",
            clock_gettime_nsec_np(CLOCK_REALTIME) / 1e6,
            info.ri_phys_footprint / mib, info.ri_resident_size / mib,
            info.ri_lifetime_max_phys_footprint / mib,
            (info.ri_user_time + info.ri_system_time) * milliseconds);
        fflush(stdout);
        usleep(20000);
    }
    return 0;
}
