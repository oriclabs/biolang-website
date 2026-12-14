/*
 * Knowledge graphs: the proteins around p53, as a network, from C.
 * https://biolang.dev/docs/tutorials/knowledge-graphs.html
 *
 * Values cross as JSON text. Each call takes its arguments as a JSON array
 * and gives a new value, so a graph can go from one call straight to the next.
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
static const char *item(const char *list, int i, char out[256]) {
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

/* The items of a list, with something between them. */
static void print_list(const char *list, const char *between) {
    char name[256];
    int n = (int)number("len", list);
    for (int i = 0; i < n; i++) printf("%s%s", i ? between : "", item(list, i, name));
    printf("\n");
}

/* A graph with an edge for each row of a table. */
static char *build(const char *rows) {
    char *a = call("col", "[%s, \"protein_a\"]", rows), *b = call("col", "[%s, \"protein_b\"]", rows);
    char *scores = call("col", "[%s, \"score\"]", rows), *g = call("graph", "[]");
    char from[256], to[256], score[256];
    int n = (int)number("nrow", rows);
    for (int i = 0; i < n; i++) {
        char *more = call("add_edge", "[%s, \"%s\", \"%s\", {\"score\": %s}]", g, item(a, i, from), item(b, i, to), item(scores, i, score));
        free(g);
        g = more;
    }
    free(a);
    free(b);
    free(scores);
    return g;
}

/* The parts of a graph, a line for each. */
static void show(const char *g) {
    char *parts = call("connected_components", "[%s]", g); /* [["BAX","BCL2"],["RB1"]] */
    char lines[2048] = "", *end;
    for (char *part = strchr(parts + 1, '['); part; part = strchr(end + 1, '[')) {
        end = strchr(part, ']');
        char *names = call("sort", "[%.*s]", (int)(end - part + 1), part);
        char *line = call("join", "[%s, \" \"]", names);
        snprintf(lines + strlen(lines), sizeof lines - strlen(lines), "%s%s", *lines ? "," : "", line);
        free(names);
        free(line);
    }
    char *sorted = call("sort", "[[%s]]", lines);
    print_list(sorted, "\n");
    free(sorted);
    free(parts);
}

static void print_size(const char *g) {
    printf("%.0f proteins, %.0f interactions\n", number("node_count", g), number("edge_count", g));
}

int main(void) {
    bl = bl_session_open();

    /* Step 1: which proteins touch each other */
    char *interactions = call("read_tsv", "[\"p53_interactions.tsv\"]");
    printf("%.0f interactions\n", number("nrow", interactions));

    /* Step 2: a graph of the surest ones */
    char *sure = call("filter_by", "[%s, \"score\", \">=\", 0.95]", interactions);
    char *g = build(sure);
    print_size(g);

    /* Step 3: the neighbours of p53 */
    char *near = call("neighbors", "[%s, \"TP53\"]", g);
    printf("TP53 touches ");
    print_list(near, ", ");
    char *touches = call("has_edge", "[%s, \"TP53\", \"BAX\"]", g);
    printf("and BAX: %s\n", strcmp(touches, "true") ? "no" : "yes");

    /* Step 4: the best connected */
    char *names = call("nodes", "[%s]", g), *sorted = call("sort", "[%s]", names), name[256];
    int n = (int)number("len", sorted), degrees[64];
    for (int i = 0; i < n; i++) {
        char *degree = call("degree", "[%s, \"%s\"]", g, item(sorted, i, name));
        degrees[i] = atoi(degree);
        free(degree);
    }
    for (int place = 0; place < 3; place++) {
        int best = 0;
        for (int i = 1; i < n; i++) if (degrees[i] > degrees[best]) best = i;
        printf("%s %d\n", item(sorted, best, name), degrees[best]);
        degrees[best] = 0;
    }

    /* Step 5: a way through the network */
    char *way = call("shortest_path", "[%s, \"RB1\", \"BAX\"]", g);
    print_list(way, " - ");

    /* Step 6: the parts it is made of */
    show(g);

    /* Step 7: the same with the less sure ones */
    char *all = build(interactions);
    show(all);

    /* Step 8: without p53 */
    char *without = call("remove_node", "[%s, \"TP53\"]", g);
    show(without);

    /* Step 9: one part by itself */
    char *repair = call("subgraph", "[%s, [\"BRCA1\", \"BRCA2\", \"PALB2\", \"RAD51\"]]", g);
    print_size(repair);

    /* Step 10: who controls whom */
    const char *pairs[][2] = {{"TP53", "MDM2"}, {"MDM2", "TP53"}, {"TP53", "CDKN1A"}, {"CDKN1A", "CDK2"},
                              {"CDK2", "RB1"}, {"RB1", "E2F1"}, {"E2F1", "CCNE1"}, {"CCNE1", "CDK2"}};
    char *controls = call("graph", "[true]"); /* true: with a direction */
    for (size_t i = 0; i < sizeof pairs / sizeof *pairs; i++) {
        char *more = call("add_edge", "[%s, \"%s\", \"%s\"]", controls, pairs[i][0], pairs[i][1]);
        free(controls);
        controls = more;
    }
    char *down = call("shortest_path", "[%s, \"TP53\", \"CCNE1\"]", controls);
    print_list(down, " > ");
    char *back = call("shortest_path", "[%s, \"CCNE1\", \"TP53\"]", controls);
    printf("back: ");
    if (strcmp(back, "null")) print_list(back, " > ");
    else printf("no way\n");

    char *values[] = {interactions, sure, g, near, touches, names, sorted, way, all, without, repair, controls, down, back};
    for (size_t i = 0; i < sizeof values / sizeof *values; i++) free(values[i]);
    bl_session_close(bl);
    return 0;
}
