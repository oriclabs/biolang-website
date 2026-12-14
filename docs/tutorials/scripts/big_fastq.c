/*
 * A big FASTQ file: go through it in batches, without loading it, from C.
 * https://biolang.dev/docs/tutorials/streaming.html
 *
 * C reads the file itself, four lines for each read, and keeps one read at a
 * time. It calls BioLang for the biology. Values cross as JSON text.
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "biolang.h"

#define PATH "many_reads.fastq"
#define MAX_LINE 512 /* raise this for longer reads */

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

/* A whole number from a record, such as 13343 from {"passed":13343}. */
static int number(const char *record, const char *key) {
    char name[64];
    snprintf(name, sizeof name, "\"%s\":", key);
    const char *at = strstr(record, name);
    return at ? atoi(at + strlen(name)) : -1;
}

static double mean_quality(const char *quality) {
    char text[2 * MAX_LINE + 8], *to = text, *answer;
    to += sprintf(to, "[\"");
    for (const char *c = quality; *c; c++) { /* a quality can hold " and \ */
        if (*c == '"' || *c == '\\') *to++ = '\\';
        *to++ = *c;
    }
    strcpy(to, "\"]");
    double mean = atof(call("mean_phred", text, &answer));
    bl_string_free(answer);
    return mean;
}

static double gc_content(const char *seq) {
    char text[MAX_LINE + 32], *answer;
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

/* The next read of the file; 0 at the end. */
static int next(FILE *file, Read *read) {
    char header[MAX_LINE], plus[MAX_LINE];
    if (!line(file, header)) return 0;
    if (!line(file, read->seq) || !line(file, plus) || !line(file, read->quality)) {
        fprintf(stderr, "the file ends inside a read\n");
        exit(1);
    }
    return sscanf(header, "@%511s", read->id) == 1;
}

static FILE *open_reads(void) {
    FILE *file = fopen(PATH, "r");
    if (!file) {
        perror(PATH);
        exit(1);
    }
    return file;
}

int main(void) {
    bl = bl_session_open();
    Read read;

    /* Step 1: open the file and take a few reads */
    FILE *file = open_reads();
    for (int i = 0; i < 3 && next(file, &read); i++) printf("%s%s", i ? ", " : "first ", read.id);
    next(file, &read);
    printf("\nnext %s\n", read.id);
    fclose(file);

    /* Step 2: go through the whole file in batches */
    int reads = 0, bases = 0;
    file = open_reads();
    while (next(file, &read)) {
        reads++;
        bases += (int)strlen(read.seq);
    }
    fclose(file);
    printf("batches %d\n", (reads + 1999) / 2000);
    printf("reads %d bases %d\n", reads, bases);

    /* Step 3: does anything change along the file? */
    int n = 0, batch = 0;
    double quality = 0, gc = 0;
    file = open_reads();
    for (int more = next(file, &read); more;) {
        quality += mean_quality(read.quality);
        gc += gc_content(read.seq);
        n++;
        more = next(file, &read);
        if (n == 2000 || !more) {
            printf("batch %d mean quality %.2f GC %.1f%%\n", ++batch, quality / n, gc / n * 100);
            n = 0;
            quality = gc = 0;
        }
    }
    fclose(file);

    /* Step 4: stop as soon as you have the answer */
    file = open_reads();
    while (next(file, &read)) {
        if (gc_content(read.seq) >= 0.7) {
            printf("first read with 70%% GC %s\n", read.id);
            break;
        }
    }
    fclose(file);

    /* Step 5: keep the good reads, from file to file */
    char *answer;
    const char *result = call("filter_reads", "[\"" PATH "\", \"good.fastq\", {\"min_len\": 60, \"min_quality\": 25}]", &answer);
    printf("kept %d of %d\n", number(result, "passed"), number(result, "total"));
    printf("too short %d low quality %d\n", number(result, "too_short"), number(result, "low_quality"));
    bl_string_free(answer);

    /* Step 6: check the new file */
    const char *stats = call("fastq_stats", "[\"good.fastq\"]", &answer);
    printf("reads %d bases %d shortest %d\n", number(stats, "n_reads"), number(stats, "total_bases"), number(stats, "min_length"));
    bl_string_free(answer);

    bl_session_close(bl);
    return 0;
}
