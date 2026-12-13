/*
 * Enrichment: which pathways does a steroid turn down? From C.
 * https://biolang.dev/docs/tutorials/enrichment.html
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

/* A list of texts, taken from JSON text such as ["a","b"]. */
typedef struct {
    char **at;
    int n;
} List;

static void add(List *list, const char *text, size_t length) {
    if (list->n % 1024 == 0) list->at = realloc(list->at, (list->n + 1024) * sizeof *list->at);
    char *copy = malloc(length + 1);
    memcpy(copy, text, length);
    copy[length] = '\0';
    list->at[list->n++] = copy;
}

/* Adds the texts from here to the closing bracket, and gives the place after it. */
static const char *read_list(const char *json, List *list) {
    const char *end = strchr(json, ']');
    for (const char *from; (from = strchr(json, '"')) && from < end;) {
        const char *to = strchr(from + 1, '"');
        add(list, from + 1, to - from - 1);
        json = to + 1;
    }
    return end + 1;
}

static void empty(List *list) {
    for (int i = 0; i < list->n; i++) free(list->at[i]);
    free(list->at);
    *list = (List){0};
}

static int compare(const void *a, const void *b) { return strcmp(*(char *const *)a, *(char *const *)b); }
static void sort(List *list) { qsort(list->at, list->n, sizeof *list->at, compare); }

/* Whether a sorted list has this text. */
static int has(const List *sorted, char *text) {
    return bsearch(&text, sorted->at, sorted->n, sizeof text, compare) != NULL;
}

/* The texts of a list that a sorted list has too. */
static List among(const List *list, const List *sorted) {
    List kept = {0};
    for (int i = 0; i < list->n; i++)
        if (has(sorted, list->at[i])) add(&kept, list->at[i], strlen(list->at[i]));
    return kept;
}

/* The list as JSON text. */
static char *json(const List *list) {
    size_t size = 3;
    for (int i = 0; i < list->n; i++) size += strlen(list->at[i]) + 3;
    char *out = malloc(size), *to = out;
    *to++ = '[';
    for (int i = 0; i < list->n; i++) to += sprintf(to, "%s\"%s\"", i ? "," : "", list->at[i]);
    strcpy(to, "]");
    return out;
}

int main(void) {
    bl = bl_session_open();

    /* Step 1: read the results for every gene */
    char *results = call("read_csv", "[\"steroid_results.csv\"]");
    printf("genes measured %.0f\n", number("nrow", results));

    /* Step 2: take the genes that were turned down */
    char *changed = call("filter_by", "[%s, \"padj\", \"<\", 0.05]", results);
    char *down = call("filter_by", "[%s, \"log2fc\", \"<=\", -1]", changed);
    printf("turned down %.0f\n", number("nrow", down));

    /* Step 3: read the pathways */
    char *pathways = call("read_gmt", "[\"reactome.gmt\"]"); /* {"$map": {name: [its genes]}} */
    printf("pathways %.0f\n", number("len", pathways));

    /* Step 4: keep only what could have been found */
    List names = {0}, known = {0}, genes = {0}, turned_down = {0};
    List *members = calloc((size_t)number("len", pathways), sizeof *members);
    for (const char *at = strchr(pathways, ':') + 1; (at = strchr(at, '"'));) {
        const char *end = strchr(at + 1, '"');
        add(&names, at + 1, end - at - 1);
        read_list(end + 1, &known);
        at = read_list(end + 1, &members[names.n - 1]);
    }
    sort(&known);
    char *measured = column(results, "gene"), *lowered = column(down, "gene");
    read_list(measured, &genes);
    read_list(lowered, &turned_down);
    List background = among(&genes, &known);
    sort(&background);
    List hits = among(&turned_down, &background);
    sort(&hits);

    int tests = 0;
    char *sets = malloc(strlen(pathways) + 1), *to = sets; /* as JSON text, for step 7 */
    *to++ = '{';
    for (int i = 0; i < names.n; i++) {
        List kept = among(&members[i], &background);
        empty(&members[i]);
        members[i] = kept;
        if (kept.n < 10 || kept.n > 500) continue;
        char *list = json(&kept);
        to += sprintf(to, "%s\"%s\":%s", tests++ ? "," : "", names.at[i], list);
        free(list);
    }
    strcpy(to, "}");
    printf("genes in a pathway %d, turned down %d\n", background.n, hits.n);
    printf("pathways to test %d\n", tests);

    /* Step 5: look at one pathway */
    int one = 0;
    while (strcmp(names.at[one], "Interleukin-4 and Interleukin-13 signaling") != 0) one++;
    List both = among(&members[one], &hits);
    int found = both.n, size = members[one].n;
    printf("found %d of %d, by chance %.1f\n", found, size, (double)size * hits.n / background.n);

    /* Step 6: could that be luck? */
    char *below = call("phyper", "[%d, %d, %d, %d]", found - 1, size, background.n - size, hits.n);
    printf("p %.7f\n", 1 - atof(below));

    /* Step 7: test every pathway */
    char *hit_list = json(&hits);
    char *enriched = call("enrich", "[%s, %s, %d]", hit_list, sets, background.n);
    char *significant = call("filter_by", "[%s, \"fdr\", \"<\", 0.05]", enriched);
    printf("significant %.0f\n", number("nrow", significant));

    /* Step 8: read the top of the list */
    char *terms = column(enriched, "term"), *overlaps = column(enriched, "overlap"), *adjusted = column(enriched, "fdr");
    List top = {0};
    read_list(terms, &top);
    const char *overlap = overlaps + 1, *fdr = adjusted + 1;
    for (int i = 0; i < 5; i++) {
        int place = 0;
        while (strcmp(names.at[place], top.at[i]) != 0) place++;
        printf("%s: %d of %d, adjusted p %.6f\n", top.at[i], atoi(overlap), members[place].n, atof(fdr));
        overlap = strchr(overlap, ',') + 1;
        fdr = strchr(fdr, ',') + 1;
    }

    /* Step 9: save the pathways */
    char *written = call("write_csv", "[%s, \"pathways.csv\"]", significant);
    char *saved = call("read_csv", "[\"pathways.csv\"]");
    printf("saved %.0f pathways\n", number("nrow", saved));

    for (int i = 0; i < names.n; i++) empty(&members[i]);
    List *lists[] = {&names, &known, &genes, &turned_down, &background, &hits, &both, &top};
    for (size_t i = 0; i < sizeof lists / sizeof *lists; i++) empty(lists[i]);
    char *texts[] = {results, changed, down, pathways, measured, lowered, sets, below, hit_list,
                     enriched, significant, terms, overlaps, adjusted, written, saved};
    for (size_t i = 0; i < sizeof texts / sizeof *texts; i++) free(texts[i]);
    free(members);
    bl_session_close(bl);
    return 0;
}
