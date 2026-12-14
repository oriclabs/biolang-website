/*
 * Two scores of a tumor, from C: how many of its repeats changed, and how many mutations it has.
 * https://biolang.dev/docs/tutorials/tumor-scores.html
 *
 * Values cross as JSON text. Each call takes its arguments as a JSON array
 * and gives a new value, so a table can go from one call straight to the next.
 */
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "biolang.h"

static uint64_t bl; /* the session */

/* One part of a record, as JSON text: part({"score":43.3,"tested":30}, "tested") is 30. Free it with free(). */
static char *part(const char *record, const char *name) {
    char key[64];
    snprintf(key, sizeof key, "\"%s\":", name);
    const char *start = strstr(record, key);
    if (!start) {
        fprintf(stderr, "no %s in %s\n", name, record);
        exit(1);
    }
    start += strlen(key);
    size_t n = 0; /* to where the part ends */
    for (int depth = 0, quoted = 0; quoted || depth || (start[n] != ',' && start[n] != '}'); n++) {
        char c = start[n];
        if (c == '"') quoted = !quoted;
        if (!quoted && (c == '{' || c == '[')) depth++;
        if (!quoted && (c == '}' || c == ']')) depth--;
    }
    char *text = malloc(n + 1);
    memcpy(text, start, n);
    text[n] = '\0';
    return text;
}

/* One number of a record. */
static double field(const char *record, const char *name) {
    char *text = part(record, name);
    double x = atof(text);
    free(text);
    return x;
}

/*
 * Calls a builtin and gives its value as JSON text. The arguments are written
 * as printf does. The library answers {"ok":true,"value":...}. Free the value with free().
 */
static char *call(const char *name, const char *format, ...) {
    va_list list;
    va_start(list, format);
    int size = vsnprintf(NULL, 0, format, list) + 1;
    va_end(list);
    char *arguments = malloc(size);
    va_start(list, format);
    vsnprintf(arguments, size, format, list);
    va_end(list);

    char *answer = bl_call(bl, name, arguments);
    free(arguments);
    if (!answer || strncmp(answer, "{\"ok\":true", 10) != 0) {
        fprintf(stderr, "%s failed: %s\n", name, answer ? answer : "no result");
        exit(1);
    }
    char *value = part(answer, "value");
    bl_string_free(answer);
    return value;
}

/* Item i of a list such as ["CA","T"] or [8.3,22.1], without quotes. */
static const char *item(const char *list, int i, char out[64]) {
    const char *from = list + 1;
    for (; i > 0; i--) from = strchr(from, ',') + 1;
    if (*from == '"') from++;
    size_t n = strcspn(from, "\",]");
    memcpy(out, from, n);
    out[n] = '\0';
    return out;
}

/* A cell of a table. */
static const char *cell(const char *table, const char *name, int row, char out[64]) {
    char *column = call("col", "[%s, \"%s\"]", table, name);
    item(column, row, out);
    free(column);
    return out;
}

static int rows(const char *table) {
    char *answer = call("nrow", "[%s]", table);
    int n = atoi(answer);
    free(answer);
    return n;
}

static void show(const char *burdens) {
    char sample[64], mutations[64], burden[64];
    for (int i = 0; i < rows(burdens); i++)
        printf("%s %s %.1f\n", cell(burdens, "sample", i, sample), cell(burdens, "mutations", i, mutations),
               atof(cell(burdens, "burden", i, burden)));
}

int main(void) {
    bl = bl_session_open();
    char text[64], chrom[64], unit[64];

    /* Step 1: the repeats of the reference */
    char *sites = call("microsatellites", "[\"tumor_reference.fa\"]");
    int n = rows(sites);
    printf("%d repeats\n", n);

    /* Step 2: how long their units are */
    char *units = call("col", "[%s, \"unit\"]", sites);
    for (size_t size = 1; size <= 4; size++) {
        int count = 0;
        for (int i = 0; i < n; i++) count += strlen(item(units, i, text)) == size;
        printf("unit of %zu: %d\n", size, count);
    }

    /* Step 3: patient A's tumor beside the same patient's blood */
    char *a = call("msi_score", "[\"tumor_a.bam\", \"normal_a.bam\", %s]", sites);
    printf("patient A: %.0f of %.0f repeats changed, score %.1f\n", field(a, "unstable"), field(a, "tested"), field(a, "score"));

    /* Step 4: the repeats that became shortest */
    char *changed = part(a, "sites"); /* a row for each repeat that was tested */
    int tested = rows(changed);
    char *chroms = call("col", "[%s, \"chrom\"]", changed), *repeated = call("col", "[%s, \"unit\"]", changed);
    char *before = call("col", "[%s, \"normal_length\"]", changed), *after = call("col", "[%s, \"tumor_length\"]", changed);
    double *lost = malloc(tested * sizeof *lost);
    for (int i = 0; i < tested; i++) lost[i] = atof(item(before, i, text)) - atof(item(after, i, text));
    for (int k = 0; k < 3 && k < tested; k++) {
        int most = 0;
        for (int i = 1; i < tested; i++)
            if (lost[i] > lost[most]) most = i;
        printf("%s %s: %.1f", item(chroms, most, chrom), item(repeated, most, unit), atof(item(before, most, text)));
        printf(" to %.1f bases\n", atof(item(after, most, text)));
        lost[most] = -1000; /* so that the next one is found */
    }

    /* Step 5: patient B */
    char *b = call("msi_score", "[\"tumor_b.bam\", \"normal_b.bam\", %s]", sites);
    printf("patient B: %.0f of %.0f repeats changed, score %.1f\n", field(b, "unstable"), field(b, "tested"), field(b, "score"));

    /* Step 6: the mutations found in both tumors */
    char *mutations = call("read_tsv", "[\"tumor_mutations.maf\"]");
    printf("%d mutations\n", rows(mutations));

    /* Step 7: mutations that change a protein, for each million bases read */
    char *panel = call("read_bed", "[\"tumor_panel.bed\"]");
    char *first = call("mutation_burden", "[%s, %s]", mutations, panel);
    show(first);

    /* Step 8: only those with enough reads to be sure */
    char *sure = call("mutation_burden", "[%s, %s, {\"min_depth\": 25, \"min_vaf\": 0.05}]", mutations, panel);
    show(sure);

    /* Step 9: the silent ones as well, as some laboratories count */
    char *coding = call("mutation_burden", "[%s, %s, {\"count\": \"coding\", \"min_depth\": 25, \"min_vaf\": 0.05}]",
                        mutations, panel);
    show(coding);

    /* Step 10: both scores together */
    const char *scores[] = {a, b};
    for (int i = 0; i < 2; i++)
        printf("patient %c: repeats %s, mutations %s\n", "AB"[i], field(scores[i], "score") >= 10 ? "unstable" : "stable",
               atof(cell(sure, "burden", i, text)) >= 10 ? "many" : "few");

    char *all[] = {sites, units, a, changed, chroms, repeated, before, after, b, mutations, panel, first, sure, coding};
    for (size_t i = 0; i < sizeof all / sizeof *all; i++) free(all[i]);
    free(lost);
    bl_session_close(bl);
    return 0;
}
