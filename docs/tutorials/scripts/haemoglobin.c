/*
 * Proteins: haemoglobin, and the one change behind sickle cell, from C.
 * https://biolang.dev/docs/tutorials/protein-analysis.html
 *
 * Values cross as JSON text. Each call takes its arguments as a JSON array
 * and gives a new value. A protein is written {"$protein": "MVHL..."}.
 */
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "biolang.h"

#define PROTEINS 3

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

/* One number of a record: field({"charge":-0.72,"gravy":0.014}, "gravy") is 0.014. */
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

static char *properties_of(const char *protein) { return call("protein_properties", "[{\"$protein\": \"%s\"}]", protein); }

/* A global alignment with BLOSUM62: a gap costs 10, and 1 for each letter in it. */
static char *align(const char *a, const char *b) {
    return call("align", "[{\"$protein\": \"%s\"}, {\"$protein\": \"%s\"}, \"global\", 0, 0, -1, -10, \"blosum62\"]", a, b);
}

int main(void) {
    bl = bl_session_open();
    char names[PROTEINS][64], seqs[PROTEINS][256], text[64];

    /* Step 1: read the proteins */
    char *proteins = call("read_fasta", "[\"haemoglobin.fasta\"]");
    char *ids = call("col", "[%s, \"id\"]", proteins), *list = call("col", "[%s, \"seq\"]", proteins);
    for (int i = 0; i < PROTEINS; i++) {
        strcpy(names[i], strrchr(item(ids, i, text), '|') + 1); /* sp|P68871|HBB_HUMAN */
        text_of(list, "$protein", i, seqs[i], sizeof seqs[i]);
        printf("%s %zu amino acids\n", names[i], strlen(seqs[i]));
    }
    const char *alpha = seqs[0], *beta = seqs[1], *mouse = seqs[2];

    /* Step 2: what is it made of? */
    char *chars = call("chars", "[{\"$protein\": \"%s\"}]", beta);
    char *letters = call("frequencies", "[%s]", chars);
    printf("leucine %.0f histidine %.0f cysteine %.0f\n", field(letters, "L"), field(letters, "H"), field(letters, "C"));

    /* Step 3: weight and charge */
    char *properties[PROTEINS];
    for (int i = 0; i < PROTEINS; i++) {
        properties[i] = properties_of(seqs[i]);
        printf("%s %.1f kDa, isoelectric point %.2f\n", names[i], field(properties[i], "molecular_weight") / 1000,
               field(properties[i], "isoelectric_point"));
    }

    /* Step 4: find a letter */
    char *places = call("find_motif", "[{\"$protein\": \"%s\"}, \"C\"]", beta); /* counted from 0 */
    printf("cysteines at ");
    for (int i = 0, n = (int)number("len", places); i < n; i++) printf("%s%d", i ? ", " : "", atoi(item(places, i, text)) + 1);
    printf("\n");

    /* Step 5: make the sickle cell change */
    char sickle[256];
    strcpy(sickle, beta);
    sickle[6] = 'V';
    printf("healthy %.10s\n", beta);
    printf("sickle  %.10s\n", sickle);

    /* Step 6: what does the change do? */
    char *blosum = call("score_matrix", "[\"blosum62\"]");
    char *to_v = call("substitution_score", "[%s, \"E\", \"V\"]", blosum);
    char *to_d = call("substitution_score", "[%s, \"E\", \"D\"]", blosum);
    printf("score E to V %.0f, E to D %.0f\n", atof(to_v), atof(to_d));
    char *changed = properties_of(sickle);
    printf("charge %.2f to %.2f\n", field(properties[1], "charge"), field(changed, "charge"));
    printf("hydropathy %.3f to %.3f\n", field(properties[1], "gravy"), field(changed, "gravy"));

    /* Step 7: align the two chains */
    char *both = align(alpha, beta);
    printf("alpha and beta score %.0f\n", field(both, "score"));

    /* Step 8: compare with the mouse */
    char *species = align(beta, mouse), a[512], b[512], differences[512] = "";
    text_of(species, "aligned1", 0, a, sizeof a);
    text_of(species, "aligned2", 0, b, sizeof b);
    int length = (int)strlen(a), differ = 0;
    for (int i = 0; i < length; i++)
        if (a[i] != b[i] && differ++ < 5) sprintf(differences + strlen(differences), " %c%d%c", a[i], i + 1, b[i]);
    printf("human and mouse score %.0f, same %d of %d\n", field(species, "score"), length - differ, length);
    printf("first differences%s\n", differences);

    /* Step 9: save a table */
    char *table = call("table", "[{\"name\": [\"%s\", \"%s\", \"%s\"], \"weight\": [%.4f, %.4f, %.4f]}]", names[0], names[1],
                       names[2], field(properties[0], "molecular_weight"), field(properties[1], "molecular_weight"),
                       field(properties[2], "molecular_weight"));
    char *written = call("write_csv", "[%s, \"proteins.csv\"]", table);
    char *saved = call("read_csv", "[\"proteins.csv\"]");
    printf("saved %.0f rows\n", number("nrow", saved));

    char *all[] = {proteins, ids, list, chars, letters, properties[0], properties[1], properties[2], places, blosum,
                   to_v, to_d, changed, both, species, table, written, saved};
    for (size_t i = 0; i < sizeof all / sizeof *all; i++) free(all[i]);
    bl_session_close(bl);
    return 0;
}
