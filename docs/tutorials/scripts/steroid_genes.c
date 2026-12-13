/*
 * RNA-seq: which genes does a steroid switch on or off? From C.
 * https://biolang.dev/docs/tutorials/rnaseq-de.html
 *
 * Values cross as JSON text. Each call takes its arguments as a JSON array
 * and gives a new value, so a table can go from one call straight to the next.
 */
#include <math.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "biolang.h"

#define SAMPLES 8

static uint64_t bl; /* the session */

/* A copy of the value after "name": in JSON text, to where its brackets close. Free it with free(). */
static char *part(const char *json, const char *name) {
    char key[64];
    snprintf(key, sizeof key, "\"%s\":", name);
    const char *start = strstr(json, key);
    if (!start) {
        fprintf(stderr, "no %s in %.200s\n", name, json);
        exit(1);
    }
    start += strlen(key);
    size_t n = 0;
    for (int depth = 0, quoted = 0; start[n]; n++) {
        char c = start[n];
        if (c == '"') quoted = !quoted;
        if (quoted) continue;
        if (depth == 0 && (c == ',' || c == '}')) break;
        if (c == '{' || c == '[') depth++;
        if (c == '}' || c == ']') depth--;
    }
    char *value = malloc(n + 1);
    memcpy(value, start, n);
    value[n] = '\0';
    return value;
}

/*
 * Calls a builtin and gives its value as JSON text. The arguments are written
 * as printf does. The library answers {"ok":true,"value":...}. Free the value
 * with free().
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

/* Item i of a list such as ["a","b"] or [8.3,22.1], without quotes. */
static const char *item(const char *list, int i, char out[64]) {
    const char *from = list + 1;
    for (; i > 0; i--) from = strchr(from, ',') + 1;
    if (*from == '"') from++;
    size_t n = strcspn(from, "\",]");
    memcpy(out, from, n);
    out[n] = '\0';
    return out;
}

/* A call that gives one number. */
static double number(const char *name, const char *value) {
    char *answer = call(name, "[%s]", value);
    double x = atof(answer);
    free(answer);
    return x;
}

static char *column(const char *table, const char *name) { return call("col", "[%s, \"%s\"]", table, name); }

/* How many rows of a table have a column that compares this way to a value. */
static int count(const char *table, const char *name, const char *compare, double value) {
    char *matching = call("filter_by", "[%s, \"%s\", \"%s\", %g]", table, name, compare, value);
    int n = (int)number("nrow", matching);
    free(matching);
    return n;
}

/* The list of counts as log2(counts per million + 1), as text. */
static char *log_list(const char *counts, double size) {
    char *out = malloc(strlen(counts) * 16 + 2), *to = out, *end;
    *to++ = '[';
    for (const char *from = counts + 1; *from && *from != ']'; from = end + (*end == ',')) {
        double x = strtod(from, &end);
        to += sprintf(to, "%s%.17g", to > out + 1 ? "," : "", log2(x / size * 1e6 + 1));
    }
    strcpy(to, "]");
    return out;
}

int main(void) {
    bl = bl_session_open();
    char a[64], b[64], c[64];

    /* Step 1: read the counts and the samples */
    char *all = call("read_tsv", "[\"airway_counts.tsv\"]");
    char *samples = call("read_tsv", "[\"airway_samples.tsv\"]");
    char *names = column(samples, "sample");
    printf("genes %.0f samples %.0f\n", number("nrow", all), number("len", names));

    /* Step 2: leave out genes with hardly any reads */
    char *counts = call("filter_low_counts", "[%s, 10, 4]", all); /* at least 10 reads in at least 4 samples */
    printf("genes left %.0f\n", number("nrow", counts));

    /* Step 3: how deeply was each sample sequenced? */
    char *factors = call("size_factors", "[%s]", counts), *reads[SAMPLES];
    double total[SAMPLES], factor[SAMPLES], depth = 0;
    for (int i = 0; i < SAMPLES; i++) {
        reads[i] = column(counts, item(names, i, a));
        total[i] = number("sum", reads[i]);
        factor[i] = atof(item(factors, i, b));
        depth += total[i] / SAMPLES;
        printf("%s %.1f million reads, factor %.3f\n", a, total[i] / 1e6, factor[i]);
    }

    /* Step 4: make the samples comparable */
    char *genes = column(counts, "gene"), *logs = call("table", "[{\"gene\": %s}]", genes);
    for (int i = 0; i < SAMPLES; i++) {
        char *list = log_list(reads[i], factor[i] * depth);
        char *one = call("table", "[{\"%s\": %s}]", item(names, i, a), list);
        char *wider = call("bind_cols", "[%s, %s]", logs, one);
        if (i == 0) strcpy(b, item(list, 0, c));
        if (i == 1) printf("%s %.2f %.2f\n", item(genes, 0, a), atof(b), atof(item(list, 0, c)));
        free(list);
        free(one);
        free(logs);
        free(reads[i]);
        logs = wider;
    }

    /* Step 5: describe the experiment */
    char *design = call("model_matrix", "[%s, \"~ cell + dex\", {\"rows\": \"sample\", \"reference\": {\"dex\": \"untrt\"}}]", samples);

    /* Step 6: test every gene */
    char *fit = call("gene_lm_fit", "[%s, %s]", logs, design);
    char *test = call("gene_lm_test", "[%s, \"dextrt\"]", fit);
    char *results = part(test, "results");
    char *changed = call("filter_by", "[%s, \"padj\", \"<\", 0.05]", results);
    printf("tested %.0f changed %.0f\n", number("nrow", results), number("nrow", changed));

    /* Step 7: up or down, and by how much? */
    printf("at least doubled %d\n", count(changed, "log2fc", ">=", 1));
    printf("at least halved %d\n", count(changed, "log2fc", "<=", -1));

    /* Step 8: look at genes named in the paper */
    const char *known[][2] = {{"DUSP1", "ENSG00000120129"}, {"PER1", "ENSG00000179094"},
                              {"TSC22D3", "ENSG00000157514"}, {"CRISPLD2", "ENSG00000103196"}};
    for (int i = 0; i < 4; i++) {
        char *row = call("filter_by", "[%s, \"gene\", \"==\", \"%s\"]", results, known[i][1]);
        char *change = column(row, "log2fc"), *padj = column(row, "padj");
        printf("%s %.1f times, adjusted p %.5f\n", known[i][0], pow(2, atof(item(change, 0, a))), atof(item(padj, 0, b)));
        free(row);
        free(change);
        free(padj);
    }

    /* Step 9: save the genes that changed */
    char *written = call("write_csv", "[%s, \"changed.csv\"]", changed);
    char *saved = call("read_csv", "[\"changed.csv\"]");
    printf("saved %.0f genes\n", number("nrow", saved));

    char *texts[] = {all, samples, names, counts, factors, genes, logs, design, fit, test, results, changed, written, saved};
    for (size_t i = 0; i < sizeof texts / sizeof *texts; i++) free(texts[i]);
    bl_session_close(bl);
    return 0;
}
