/*
 * FASTQ quality control: check, trim, filter and save sequencing reads, from C.
 * https://biolang.dev/docs/tutorials/fastq-pipeline.html
 *
 * C reads and writes the file itself, four lines for each read, and calls
 * BioLang for the biology. Values cross as JSON text.
 */
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "biolang.h"

/* Raise these for a file with more reads or longer ones. */
#define MAX_READS 1000
#define MAX_LINE 512

typedef struct {
    char id[MAX_LINE], seq[MAX_LINE], quality[MAX_LINE];
} Read;

static uint64_t bl; /* the session */

/*
 * Calls a builtin and returns its value, as JSON text. The library answers
 * {"ok":true,"value":...}; free the whole answer with bl_string_free(*answer).
 */
static const char *call(const char *name, const char *arguments, char **answer) {
    *answer = bl_call(bl, name, arguments);
    const char *value = *answer ? strstr(*answer, "\"value\":") : NULL;
    if (!value || strstr(*answer, "\"ok\":false")) {
        fprintf(stderr, "%s failed: %s\n", name, *answer ? *answer : "no result");
        exit(1);
    }
    return value + strlen("\"value\":");
}

/* ["<quality>" <more>] as JSON: a quality can hold the letters " and \. */
static const char *arguments(char out[3 * MAX_LINE], const char *quality, const char *more) {
    char *to = out;
    to += sprintf(to, "[\"");
    for (const char *c = quality; *c; c++) {
        if (*c == '"' || *c == '\\') *to++ = '\\';
        *to++ = *c;
    }
    sprintf(to, "\"%s]", more);
    return out;
}

static double mean_quality(const char *quality) {
    char text[3 * MAX_LINE], *answer;
    double mean = atof(call("mean_phred", arguments(text, quality, ""), &answer));
    bl_string_free(answer);
    return mean;
}

/* How many bases trim_quality leaves: the length of the text it returns. */
static int trimmed_length(const char *quality) {
    char text[3 * MAX_LINE], *answer;
    const char *c = call("trim_quality", arguments(text, quality, ", 20"), &answer) + 1;
    int n = 0;
    for (; *c != '"'; c++, n++) {
        if (*c == '\\') c++;
    }
    bl_string_free(answer);
    return n;
}

static double gc_content(const char *seq) {
    char text[2 * MAX_LINE], *answer;
    snprintf(text, sizeof text, "[{\"$dna\": \"%s\"}]", seq);
    double gc = atof(call("gc_content", text, &answer));
    bl_string_free(answer);
    return gc;
}

/* One line of the file, without its line ending; 0 at the end of the file. */
static int line(FILE *file, char out[MAX_LINE]) {
    if (!fgets(out, MAX_LINE, file)) return 0;
    if (!strchr(out, '\n') && !feof(file)) {
        fprintf(stderr, "a line is longer than MAX_LINE, %d\n", MAX_LINE);
        exit(1);
    }
    out[strcspn(out, "\r\n")] = '\0';
    return 1;
}

static void report(const char *name, const Read *reads, int n) {
    int bases = 0;
    double total = 0;
    for (int i = 0; i < n; i++) {
        int length = (int)strlen(reads[i].quality);
        bases += length;
        total += mean_quality(reads[i].quality) * length;
    }
    printf("%s reads %d bases %d mean quality %.2f\n", name, n, bases, total / bases);
}

static Read reads[MAX_READS], kept[MAX_READS];
static double means[MAX_READS];
static int left[MAX_READS];

int main(void) {
    bl = bl_session_open();

    /* Step 1: read the file */
    FILE *file = fopen("reads.fastq", "r");
    if (!file) {
        perror("reads.fastq");
        return 1;
    }
    char header[MAX_LINE], plus[MAX_LINE];
    int n = 0;
    while (n < MAX_READS && line(file, header) && line(file, reads[n].seq) && line(file, plus) && line(file, reads[n].quality)) {
        sscanf(header, "@%511s", reads[n].id);
        n++;
    }
    if (n == MAX_READS && line(file, header)) {
        fprintf(stderr, "the file has more reads than MAX_READS, %d\n", MAX_READS);
        return 1;
    }
    fclose(file);
    printf("reads %d\n", n);
    printf("first %s length %d\n", reads[0].id, (int)strlen(reads[0].seq));
    printf("starts %.20s\n", reads[0].seq);

    /* Step 2: the quality letters are scores */
    printf("letters %.10s\n", reads[0].quality);
    printf("scores");
    for (int i = 0; i < 10; i++) printf(" %d", reads[0].quality[i] - 33);
    printf("\n");

    /* Step 3: what a score means */
    for (int q = 10; q <= 30; q += 10) printf("Q%d chance of error %.4f\n", q, pow(10, -q / 10.0));

    /* Step 4: the mean quality of each read */
    for (int i = 0; i < n; i++) means[i] = mean_quality(reads[i].quality);
    for (int i = 0; i < 5; i++) printf("%s mean quality %.2f\n", reads[i].id, means[i]);

    /* Step 5: how many reads are good */
    int low = 0, middle = 0, high = 0;
    for (int i = 0; i < n; i++) {
        if (means[i] < 20) low++;
        else if (means[i] < 30) middle++;
        else high++;
    }
    printf("below 20: %d\n", low);
    printf("20 to 30: %d\n", middle);
    printf("30 or more: %d\n", high);

    /* Step 6: trim the bad end of each read */
    int cut_reads = 0, cut_bases = 0;
    for (int i = 0; i < n; i++) {
        left[i] = trimmed_length(reads[i].quality);
        int cut = (int)strlen(reads[i].quality) - left[i];
        cut_reads += cut > 0;
        cut_bases += cut;
    }
    printf("read005 %d bases, %d after trimming\n", (int)strlen(reads[4].quality), left[4]);
    printf("reads trimmed %d\n", cut_reads);
    printf("bases removed %d\n", cut_bases);

    /* Step 7: keep the reads that are long and good enough */
    int n_kept = 0;
    for (int i = 0; i < n; i++) {
        Read r = reads[i];
        r.seq[left[i]] = r.quality[left[i]] = '\0';
        if (left[i] >= 50 && mean_quality(r.quality) >= 25) kept[n_kept++] = r;
    }
    printf("kept %d of %d\n", n_kept, n);

    /* Step 8: before and after */
    report("before", reads, n);
    report("after", kept, n_kept);
    double gc = 0;
    for (int i = 0; i < n_kept; i++) gc += gc_content(kept[i].seq);
    printf("GC content %.2f%%\n", gc / n_kept * 100);

    /* Step 9: save the clean reads */
    file = fopen("clean.fastq", "w");
    if (!file) {
        perror("clean.fastq");
        return 1;
    }
    for (int i = 0; i < n_kept; i++) fprintf(file, "@%s\n%s\n+\n%s\n", kept[i].id, kept[i].seq, kept[i].quality);
    fclose(file);
    char *answer;
    const char *stats = call("fastq_stats", "[\"clean.fastq\"]", &answer);
    printf("saved %d reads\n", atoi(strstr(stats, "\"n_reads\":") + strlen("\"n_reads\":")));
    bl_string_free(answer);

    bl_session_close(bl);
    return 0;
}
