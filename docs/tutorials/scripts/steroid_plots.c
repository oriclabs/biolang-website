/*
 * Plots: see what a steroid does to 14,981 genes. From C.
 * https://biolang.dev/docs/tutorials/visualization.html
 *
 * Values cross as JSON text. Each call takes its arguments as a JSON array
 * and gives a new value, so a picture can go from one call straight to the next.
 */
#include <math.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "biolang.h"

static uint64_t bl; /* the session */

/*
 * Calls a builtin and gives its value as JSON text. The arguments are written
 * as printf does. The library answers {"ok":true,"value":...,"output":...}. Free the value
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
    char *value = answer ? strstr(answer, "\"value\":") : NULL;
    if (!value || strncmp(answer, "{\"ok\":true", 10) != 0) {
        fprintf(stderr, "%s failed: %s\n", name, answer ? answer : "no result");
        exit(1);
    }
    value += strlen("\"value\":");
    size_t n = 0; /* to where the value ends */
    for (int depth = 0, quoted = 0; quoted || depth || (value[n] != ',' && value[n] != '}'); n++) {
        char c = value[n];
        if (c == '\\') {
            n++; /* \" does not end a text */
            continue;
        }
        if (c == '"') quoted = !quoted;
        if (!quoted && (c == '{' || c == '[')) depth++;
        if (!quoted && (c == '}' || c == ']')) depth--;
    }
    char *copy = malloc(n + 1);
    memcpy(copy, value, n);
    copy[n] = '\0';
    bl_string_free(answer);
    return copy;
}

/* A call that gives one number. */
static double number(const char *name, const char *value) {
    char *answer = call(name, "[%s]", value);
    double x = atof(answer);
    free(answer);
    return x;
}

static char *column(const char *table, const char *name) { return call("col", "[%s, \"%s\"]", table, name); }

/* Reads up to `most` numbers from JSON text such as [1.5,2]. */
static int numbers(const char *json, double *out, int most) {
    int n = 0;
    for (const char *at = json; at && at[1] != ']' && n < most; at = strchr(at + 1, ',')) out[n++] = atof(at + 1);
    return n;
}

static void save(char *picture, const char *path) {
    free(call("save_svg", "[%s, \"%s\"]", picture, path));
    free(picture);
}

enum { GENES = 20, SAMPLES = 8 };

int main(void) {
    bl = bl_session_open();

    /* Step 1: read the results for every gene */
    char *results = call("read_csv", "[\"steroid_results.csv\"]");
    int genes = (int)number("nrow", results);
    printf("genes %d\n", genes);

    /* Step 2: draw a histogram of the changes */
    char *changes = column(results, "log2fc");
    double *change = malloc(genes * sizeof *change);
    int small = 0;
    numbers(changes, change, genes);
    for (int i = 0; i < genes; i++) small += fabs(change[i]) < 1;
    printf("less than doubled or halved %d\n", small);
    save(call("histogram", "[%s, {\"title\": \"Most genes hardly change\"}]", changes), "histogram.svg");

    /* Step 3: draw a volcano plot */
    char *certain = call("filter_by", "[%s, \"padj\", \"<\", 0.05]", results);
    char *up = call("filter_by", "[%s, \"log2fc\", \">=\", 1]", certain);
    char *down = call("filter_by", "[%s, \"log2fc\", \"<=\", -1]", certain);
    printf("up %.0f, down %.0f\n", number("nrow", up), number("nrow", down));
    save(call("volcano", "[%s, {\"p\": \"padj\", \"title\": \"With the steroid, against without\"}]", results),
         "volcano.svg");

    /* Step 4: draw a heatmap of the top genes */
    const char *samples[SAMPLES] = {"untreated_1", "untreated_2", "untreated_3", "untreated_4",
                                    "treated_1",   "treated_2",   "treated_3",   "treated_4"};
    char *levels = call("read_csv", "[\"steroid_levels.csv\"]");
    char *names = column(levels, "gene"); /* ["ZBTB16",...] */
    double level[SAMPLES][GENES];
    for (int s = 0; s < SAMPLES; s++) {
        char *values = column(levels, samples[s]);
        numbers(values, level[s], GENES);
        free(values);
    }
    char scores[GENES * SAMPLES * 32] = "", *to = scores, labels[SAMPLES * 16] = "", *label = labels;
    for (int s = 0; s < SAMPLES; s++) label += sprintf(label, "%s\"%s\"", s ? "," : "", samples[s]);
    for (int g = 0; g < GENES; g++) {
        char row[SAMPLES * 32], *at = row;
        for (int s = 0; s < SAMPLES; s++) at += sprintf(at, "%s%.17g", s ? "," : "", level[s][g]);
        char *score = call("normalize", "[[%s], \"zscore\"]", row);
        to += sprintf(to, "%s%s", g ? "," : "", score);
        if (g == 0) {
            double z[SAMPLES];
            numbers(score, z, SAMPLES);
            printf("%.*s", (int)strcspn(names + 2, "\""), names + 2);
            for (int s = 0; s < SAMPLES; s++) printf(" %.2f", z[s]);
            printf("\n");
        }
        free(score);
    }
    save(call("heatmap", "[[%s], {\"row_labels\": %s, \"col_labels\": [%s], \"title\": \"The top 20 genes\"}]", scores,
              names, labels),
         "heatmap.svg");

    /* Step 5: look at one gene */
    int gene = 0; /* its place: how many commas come before it */
    for (const char *at = names; at < strstr(names, "\"PER1\""); at++) gene += *at == ',';
    char rows[SAMPLES * 64] = "", *end = rows;
    for (int s = 0; s < SAMPLES; s++)
        end += sprintf(end, "%s[\"%.*s\",%.17g]", s ? "," : "", (int)strcspn(samples[s], "_"), samples[s], level[s][gene]);
    char one[sizeof rows + 64];
    sprintf(one, "{\"$table\": {\"columns\": [\"group\", \"level\"], \"rows\": [%s]}}", rows);
    for (int treated = 0; treated < 2; treated++) {
        const char *group = treated ? "treated" : "untreated";
        char *some = call("filter_by", "[%s, \"group\", \"==\", \"%s\"]", one, group), *values = column(some, "level");
        printf("PER1 %s: median %.2f\n", group, number("median", values));
        free(some);
        free(values);
    }
    save(call("layered_plot",
              "[%s, {\"x\": \"group\", \"y\": \"level\", \"title\": \"PER1\","
              " \"layers\": [{\"geom\": \"boxplot\"}, {\"geom\": \"point\"}]}]",
              one),
         "boxplot.svg");

    char *texts[] = {results, changes, certain, up, down, levels, names};
    for (size_t i = 0; i < sizeof texts / sizeof *texts; i++) free(texts[i]);
    free(change);
    bl_session_close(bl);
    return 0;
}
