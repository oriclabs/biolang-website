/*
 * Statistics: describe, compare, correlate and correct for many tests, from C.
 * https://biolang.dev/docs/tutorials/statistics.html
 *
 * Values cross as JSON text. Each call takes its arguments as a JSON array
 * and gives a new value, so a column can go from one call straight to the next.
 */
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "biolang.h"

static uint64_t bl; /* the session */

/*
 * Calls a builtin and gives its value as JSON text. The arguments are written
 * as printf does. The library answers {"ok":true,"value":...}, so the value is
 * the text from "value": to where its brackets close. Free it with free().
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
    char *start = answer ? strstr(answer, "\"value\":") : NULL;
    if (!start || strstr(answer, "\"ok\":false")) {
        fprintf(stderr, "%s failed: %s\n", name, answer ? answer : "no result");
        exit(1);
    }
    start += strlen("\"value\":");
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
    bl_string_free(answer);
    return value;
}

/* Item i of a list such as [8.3,22.1], as text. */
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

/* One number of a record: field({"f_statistic":10.5,"p_value":0.002}, "p_value") is 0.002. */
static double field(const char *record, const char *name) {
    char key[64];
    snprintf(key, sizeof key, "\"%s\":", name);
    const char *at = strstr(record, key);
    if (!at) {
        fprintf(stderr, "no field %s in %s\n", name, record);
        exit(1);
    }
    return atof(at + strlen(key));
}

/* One column of the patients in a group. */
static char *in_group(const char *trial, const char *group, const char *name) {
    char *rows = call("filter_by", "[%s, \"group\", \"==\", \"%s\"]", trial, group);
    char *values = call("col", "[%s, \"%s\"]", rows, name);
    free(rows);
    return values;
}

static double quantile(const char *values, const char *q) {
    char *answer = call("quantile", "[%s, %s]", values, q);
    double x = atof(answer);
    free(answer);
    return x;
}

int main(void) {
    bl = bl_session_open();

    /* Step 1: read the file */
    char *trial = call("read_csv", "[\"trial.csv\"]");
    char *placebo = in_group(trial, "placebo", "after"), *low = in_group(trial, "low", "after"),
         *high = in_group(trial, "high", "after");
    printf("patients %.0f\n", number("nrow", trial));
    printf("placebo %.0f low %.0f high %.0f\n", number("len", placebo), number("len", low), number("len", high));

    /* Step 2: describe one column */
    char *after = call("col", "[%s, \"after\"]", trial);
    printf("mean %.2f median %.2f\n", number("mean", after), number("median", after));
    printf("standard deviation %.2f\n", number("stdev", after));
    printf("middle half %.2f to %.2f\n", quantile(after, "0.25"), quantile(after, "0.75"));

    /* Step 3: compare two groups */
    char *t = call("ttest", "[%s, %s]", high, placebo); /* Welch's t-test */
    printf("placebo mean %.2f high mean %.2f\n", number("mean", placebo), number("mean", high));
    printf("difference %.2f p %.4f\n", field(t, "mean_diff"), field(t, "p_value"));
    printf("95%% interval %.2f to %.2f\n", field(t, "confidence_lower"), field(t, "confidence_upper"));

    /* Step 4: the same question, by rank */
    char *ranks = call("wilcoxon", "[%s, %s]", high, placebo);
    printf("U %.0f p %.4f\n", field(ranks, "u_group_a"), field(ranks, "p_value"));

    /* Step 5: before and after, in the same patients */
    char *before = in_group(trial, "high", "before");
    char *change = call("ttest_paired", "[%s, %s]", high, before);
    printf("mean change %.2f p %.4f\n", field(change, "mean_diff"), field(change, "p_value"));

    /* Step 6: three groups at once */
    char *anova = call("anova", "[[%s, %s, %s]]", placebo, low, high);
    printf("F %.2f p %.4f\n", field(anova, "f_statistic"), field(anova, "p_value"));

    /* Step 7: do two measurements go together? */
    char *marker = call("col", "[%s, \"marker\"]", trial);
    char *pearson = call("cor", "[%s, %s]", after, marker);
    char *spearman = call("spearman", "[%s, %s]", after, marker);
    printf("Pearson %.3f\n", atof(pearson));
    printf("Spearman %.3f\n", field(spearman, "coefficient"));

    /* Step 8: fit a line */
    char *dose = call("col", "[%s, \"dose\"]", trial);
    char *line = call("lm", "[%s, %s]", dose, after);
    double start = field(line, "intercept"), slope = field(line, "slope");
    printf("start %.2f per mg %.3f\n", start, slope);
    printf("R squared %.3f\n", field(line, "r_squared"));
    printf("at 15 mg %.2f\n", start + 15 * slope);

    /* Step 9: many tests */
    const char *pvalues = "[0.001, 0.012, 0.028, 0.045, 0.2]"; /* one for each of five genes */
    char *adjusted = call("p_adjust", "[%s, \"BH\"]", pvalues), text[64];
    int raw = 0, kept = 0;
    printf("adjusted");
    for (int i = 0; i < 5; i++) {
        double p = atof(item(adjusted, i, text));
        printf(" %.3f", p);
        kept += p < 0.05;
        raw += atof(item(pvalues, i, text)) < 0.05;
    }
    printf("\nbelow 0.05: %d before, %d after\n", raw, kept);

    char *all[] = {trial, placebo, low, high, after, t, ranks, before, change, anova, marker, pearson, spearman, dose, line, adjusted};
    for (size_t i = 0; i < sizeof all / sizeof *all; i++) free(all[i]);
    bl_session_close(bl);
    return 0;
}
