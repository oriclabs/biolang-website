/*
 * Working with tables: choose, filter, sort, group, join and save, from C.
 * https://biolang.dev/docs/tutorials/tables.html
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

/* Item i of a list such as ["TP53","MYC"] or [8.3,22.1], without quotes. */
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

/* A label, then the items of a list, with commas. */
static void print_list(const char *label, char *list) {
    char text[64];
    int n = (int)number("len", list);
    printf("%s ", label);
    for (int i = 0; i < n; i++) printf("%s%s", i ? ", " : "", item(list, i, text));
    printf("\n");
    free(list);
}

static char *column(const char *table, const char *name) { return call("col", "[%s, \"%s\"]", table, name); }

/* Two or three columns of a table, a line for each row; the last is a number. */
static void print_rows(const char *table, const char *first, const char *second, const char *format, const char *last) {
    char a[64], b[64], x[64];
    char *names = column(table, first), *numbers = column(table, last);
    char *middle = second ? column(table, second) : NULL;
    int n = (int)number("nrow", table);
    for (int i = 0; i < n; i++) {
        printf("%s ", item(names, i, a));
        if (middle) printf("%s ", item(middle, i, b));
        printf(format, atof(item(numbers, i, x)));
    }
    free(names);
    free(middle);
    free(numbers);
}

int main(void) {
    bl = bl_session_open();
    char text[64];

    /* Step 1: read the file */
    char *genes = call("read_csv", "[\"expression.csv\"]");
    printf("rows %.0f columns %.0f\n", number("nrow", genes), number("ncol", genes));
    print_list("columns", call("colnames", "[%s]", genes));
    char *names = column(genes, "gene"), *values = column(genes, "sample1"), *conditions = column(genes, "condition");
    printf("first %s", item(names, 0, text));
    printf(" %.1f", atof(item(values, 0, text)));
    printf(" %s\n", item(conditions, 0, text));

    /* Step 2: choose columns */
    char *chosen = call("select", "[%s, \"gene\", \"sample1\", \"condition\"]", genes);
    print_list("selected", call("colnames", "[%s]", chosen));
    char *renamed = call("rename", "[%s, \"sample1\", \"expression\"]", chosen);
    print_list("renamed", call("colnames", "[%s]", renamed));

    /* Step 3: filter rows */
    char *control = call("filter_by", "[%s, \"condition\", \"==\", \"control\"]", genes);
    print_list("control", column(control, "gene"));
    char *high = call("filter_by", "[%s, \"sample1\", \">\", 10]", genes);
    print_list("above 10", column(high, "gene"));

    /* Step 4: sort */
    char *sorted = call("arrange", "[%s, \"-sample1\"]", genes); /* - means largest first */
    char *top = call("head", "[%s, 3]", sorted);
    print_rows(top, "gene", NULL, "%.1f\n", "sample1");

    /* Step 5: add a column */
    char *samples[3] = {column(genes, "sample1"), column(genes, "sample2"), column(genes, "sample3")};
    char means[2048] = "{\"$table\": {\"columns\": [\"mean\"], \"rows\": [";
    int n = (int)number("nrow", genes);
    for (int i = 0; i < n; i++) {
        double sum = 0;
        for (int s = 0; s < 3; s++) sum += atof(item(samples[s], i, text));
        size_t end = strlen(means);
        snprintf(means + end, sizeof means - end, "%s[%.15g]", i ? ", " : "", sum / 3);
    }
    strcat(means, "]}}");
    char *with_mean = call("bind_cols", "[%s, %s]", genes, means);
    char *start = call("head", "[%s, 3]", with_mean);
    print_rows(start, "gene", NULL, "mean %.2f\n", "mean");

    /* Step 6: group and summarize */
    const char *groups[] = {"control", "treatment"};
    for (int g = 0; g < 2; g++) {
        char *group = call("filter_by", "[%s, \"condition\", \"==\", \"%s\"]", with_mean, groups[g]);
        char *in_group = column(group, "mean");
        printf("%s genes %.0f mean %.2f highest %.2f\n", groups[g], number("len", in_group),
               number("mean", in_group), number("max", in_group));
        free(in_group);
        free(group);
    }

    /* Step 7: join two tables */
    const char *places =
        "{\"$table\": {\"columns\": [\"gene\", \"chromosome\"],"
        " \"rows\": [[\"BRCA1\", \"chr17\"], [\"TP53\", \"chr17\"], [\"EGFR\", \"chr7\"]]}}";
    char *joined = call("inner_join", "[%s, %s, \"gene\"]", genes, places);
    print_rows(joined, "gene", "chromosome", "%.1f\n", "sample1");
    char *others = call("anti_join", "[%s, %s, \"gene\"]", genes, places);
    printf("no chromosome %.0f\n", number("nrow", others));

    /* Step 8: one row for each measurement, and back */
    char *lengthened = call("pivot_longer", "[%s, [\"sample1\", \"sample2\", \"sample3\"], \"sample\", \"expression\"]", genes);
    printf("long rows %.0f\n", number("nrow", lengthened));
    char *first = call("head", "[%s, 3]", lengthened);
    print_rows(first, "gene", "sample", "%.1f\n", "expression");
    char *widened = call("pivot_wider", "[%s, \"sample\", \"expression\"]", lengthened);
    printf("wide rows %.0f\n", number("nrow", widened));

    /* Step 9: put it together and save */
    char *treated = call("filter_by", "[%s, \"condition\", \"==\", \"treatment\"]", with_mean);
    char *ordered = call("arrange", "[%s, \"-mean\"]", treated);
    char *result = call("select", "[%s, \"gene\", \"mean\", \"pvalue\"]", ordered);
    char *written = call("write_csv", "[%s, \"treated.csv\"]", result);
    char *saved = call("read_csv", "[\"treated.csv\"]");
    char *best = column(saved, "gene");
    printf("saved %.0f rows, highest %s\n", number("nrow", saved), item(best, 0, text));

    char *all[] = {genes, names, values, conditions, chosen, renamed, control, high, sorted, top, samples[0], samples[1],
                   samples[2], with_mean, start, joined, others, lengthened, first, widened, treated, ordered, result,
                   written, saved, best};
    for (size_t i = 0; i < sizeof all / sizeof *all; i++) free(all[i]);
    bl_session_close(bl);
    return 0;
}
