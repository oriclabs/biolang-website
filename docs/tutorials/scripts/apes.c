/*
 * Comparing species: which ape is our closest relative? From C.
 * https://biolang.dev/docs/tutorials/multispecies.html
 *
 * Values cross as JSON text. Each call takes its arguments as a JSON array
 * and gives a new value. A gene is written {"$dna": "ATGA..."}.
 */
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "biolang.h"

#define SPECIES 6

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

/* The text after the n-th "name":" in JSON, up to the closing quote. */
static void text_of(const char *json, const char *name, int n, char *out, size_t size) {
    char key[64];
    snprintf(key, sizeof key, "\"%s\":\"", name);
    const char *from = json;
    for (; n >= 0 && from; n--) {
        from = strstr(from, key);
        if (from) from += strlen(key);
    }
    size_t length = from ? strcspn(from, "\"") : 0;
    if (length >= size) length = size - 1;
    if (from) memcpy(out, from, length);
    out[length] = '\0';
}

/* How many letters differ between two sequences of the same length. */
static int differ(const char *a, const char *b) {
    char *answer = call("hamming_distance", "[%s, %s]", a, b);
    int n = atoi(answer);
    free(answer);
    return n;
}

int main(void) {
    bl = bl_session_open();
    char names[SPECIES][64], genes[SPECIES][1200], *proteins[SPECIES];

    /* Step 1: read the same gene of six species */
    char *table = call("read_fasta", "[\"primate_cytb.fa\"]");
    char *ids = call("col", "[%s, \"id\"]", table), *seqs = call("col", "[%s, \"seq\"]", table);
    for (int i = 0; i < SPECIES; i++) {
        char letters[1160];
        item(ids, i, names[i]);
        text_of(seqs, "$dna", i, letters, sizeof letters);
        snprintf(genes[i], sizeof genes[i], "{\"$dna\": \"%s\"}", letters);
    }
    double bases = number("seq_len", genes[0]);
    printf("species %.0f, bases %.0f\n", number("nrow", table), bases);

    /* Step 2: compare each gene with the human one */
    for (int i = 1; i < SPECIES; i++) {
        int differences = differ(genes[0], genes[i]);
        printf("%s %d differences, %.1f%% the same\n", names[i], differences, 100 * (1 - differences / bases));
    }

    /* Step 3: translate the genes */
    for (int i = 0; i < SPECIES; i++) proteins[i] = call("translate", "[%s, {\"table\": 2}]", genes[i]);
    char *standard = call("translate", "[%s]", genes[0]);
    printf("mitochondrial code %.0f letters, standard code %.0f\n", number("seq_len", proteins[0]), number("seq_len", standard));

    /* Step 4: compare the proteins */
    for (int i = 1; i < SPECIES; i++) printf("%s%s %d", i > 1 ? ", " : "", names[i], differ(proteins[0], proteins[i]));
    printf("\n");

    /* Step 5: measure every pair */
    char *aligned = call("read_alignment", "[\"primate_cytb.fa\"]");
    char *distances = call("distance_matrix", "[%s]", aligned);
    char *apart = call("matrix_at", "[%s, 1, 2]", distances);
    printf("chimpanzee to gorilla %.4f\n", atof(apart));

    /* Step 6: build the tree */
    char *joined = call("neighbor_joining", "[%s]", distances);
    char *rooted = call("tree_reroot", "[%s, \"macaque\"]", joined);
    char *ordered = call("tree_ladderize", "[%s]", rooted);
    char *tree = call("to_newick", "[%s]", ordered); /* "(macaque:0.06,(gibbon:..." */
    for (const char *at = tree + 1; *at && *at != '"'; at++) {
        if (*at == ':') at += strspn(at, ":0123456789."); /* leave out the lengths */
        putchar(*at);
    }
    printf("\n");

    /* Step 7: draw the tree */
    char *picture = call("phylo_tree", "[%s, {\"title\": \"Cytochrome b of six primates\"}]", tree);
    char *saved = call("save_svg", "[%s, \"tree.svg\"]", picture);

    char *texts[] = {table, ids, seqs, standard, aligned, distances, apart, joined, rooted, ordered, tree, picture, saved};
    for (size_t i = 0; i < sizeof texts / sizeof *texts; i++) free(texts[i]);
    for (int i = 0; i < SPECIES; i++) free(proteins[i]);
    bl_session_close(bl);
    return 0;
}
