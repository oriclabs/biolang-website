/*
 * Hello Genomics: the ten steps of the first BioLang tutorial, from C.
 * https://biolang.dev/docs/tutorials/hello-genomics.html
 *
 * Values cross as JSON text. A DNA sequence is {"$dna": "ATG"}, and a call
 * takes its arguments as a JSON array and returns the result as JSON.
 */
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "biolang.h"

#define DNA "{\"$dna\": \"%s\"}"

static uint64_t bl; /* the session */

/*
 * Calls a builtin and copies its value, as JSON text, into out: the arguments
 * are written as printf does. The library answers {"ok":true,"value":...}, so
 * the value is the text from "value": to where its brackets close.
 */
static const char *call(char out[1024], const char *name, const char *format, ...) {
    char arguments[1024];
    va_list list;
    va_start(list, format);
    vsnprintf(arguments, sizeof arguments, format, list);
    va_end(list);

    char *result = bl_call(bl, name, arguments);
    const char *start = result ? strstr(result, "\"value\":") : NULL;
    if (!start || strstr(result, "\"ok\":false")) {
        fprintf(stderr, "%s failed: %s\n", name, result ? result : "no result");
        exit(1);
    }
    start += strlen("\"value\":");
    size_t n = 0;
    for (int depth = 0, quoted = 0; start[n] && n < 1023; n++) {
        char c = start[n];
        if (c == '"') quoted = !quoted;
        if (quoted) continue;
        if (depth == 0 && (c == ',' || c == '}')) break;
        if (c == '{' || c == '[') depth++;
        if (c == '}' || c == ']') depth--;
    }
    memcpy(out, start, n);
    out[n] = '\0';
    bl_string_free(result);
    return out;
}

/* The letters in {"$dna":"ATG"}, or the text in "ATG". */
static const char *letters(const char *value, char out[1024]) {
    const char *from = strchr(value, ':');
    from = strchr(from ? from : value, '"') + 1;
    size_t n = strcspn(from, "\"");
    memcpy(out, from, n);
    out[n] = '\0';
    return out;
}

/* One number of a record: field({"A":4,"C":5}, "C") is 5. */
static int field(const char *record, const char *name) {
    char key[32];
    snprintf(key, sizeof key, "\"%s\":", name);
    return atoi(strstr(record, key) + strlen(key));
}

static double gc_content(const char *seq) {
    char value[1024];
    return atof(call(value, "gc_content", "[" DNA "]", seq));
}

static const char *starts_with_atg(const char *seq) {
    char value[1024], text[1024];
    call(value, "slice", "[" DNA ", 0, 3]", seq);
    return strcmp(letters(value, text), "ATG") == 0 ? "true" : "false";
}

int main(void) {
    char value[1024], text[1024], rna[1024], protein[1024];
    bl = bl_session_open();
    if (bl == 0) return 1;

    /* Step 1: a DNA sequence */
    const char *seq = "ATGCGATCGATCGATCG";
    int length = atoi(call(value, "len", "[" DNA "]", seq));
    printf("sequence %s\n", seq);
    printf("length %d\n", length);
    printf("type %s\n", letters(call(value, "type", "[" DNA "]", seq), text));

    /* Step 2: base composition and GC content */
    char counts[1024];
    call(counts, "base_counts", "[" DNA "]", seq);
    printf("base_counts A %d C %d G %d T %d\n", field(counts, "A"), field(counts, "C"),
           field(counts, "G"), field(counts, "T"));
    double gc = gc_content(seq);
    printf("gc_content %.4f\n", gc);
    printf("at_content %.4f\n", 1 - gc);

    /* Step 3: reverse complement, and back again */
    const char *forward = "ATGCGATCG";
    char revcomp[1024];
    call(revcomp, "reverse_complement", "[" DNA "]", forward);
    printf("reverse_complement %s\n", letters(revcomp, text));
    call(value, "reverse_complement", "[%s]", revcomp);
    printf("round_trip %s\n", strcmp(letters(value, text), forward) == 0 ? "true" : "false");

    /* Step 4: transcription, DNA to RNA */
    call(rna, "transcribe", "[" DNA "]", forward);
    printf("transcription %s\n", letters(rna, text));
    printf("type %s\n", letters(call(value, "type", "[%s]", rna), text));

    /* Step 5: translation, up to the first stop codon */
    call(rna, "transcribe", "[" DNA "]", "ATGGCTAGCAAATGA");
    call(protein, "translate", "[%s]", rna);
    printf("translation %s\n", letters(protein, text));
    printf("type %s\n", letters(call(value, "type", "[%s]", protein), text));

    /* Step 6: slices, counted from 0, the end left out */
    printf("first_five %s\n", letters(call(value, "slice", "[" DNA ", 0, 5]", seq), text));
    printf("rest %s\n", letters(call(value, "slice", "[" DNA ", 5, %d]", seq, length), text));
    printf("first_codon %s\n", letters(call(value, "slice", "[" DNA ", 0, 3]", seq), text));

    /* Step 7: classifying */
    gc = gc_content(forward);
    printf("class %s\n", gc > 0.6 ? "high GC" : gc > 0.4 ? "medium GC" : "low GC");
    printf("starts_with_ATG %s\n", starts_with_atg(forward));

    /* Step 8: a small report */
    const char *gene = "ATGGCTAGCAAATTTCCCGGGATCGATCGATCGATGA";
    call(rna, "transcribe", "[" DNA "]", gene);
    call(protein, "translate", "[%s]", rna);
    printf("report length %s bp\n", call(value, "len", "[" DNA "]", gene));
    printf("report GC %.2f%%\n", gc_content(gene) * 100);
    printf("report protein %s (%s aa)\n", letters(protein, text), call(value, "len", "[%s]", protein));
    printf("report ATG sites [");
    call(value, "find_motif", "[" DNA ", " DNA "]", gene, "ATG");
    for (const char *p = value; *p; p++) {
        if (*p == ',') printf(", ");
        else if (*p >= '0' && *p <= '9') putchar(*p);
    }
    printf("]\n");
    call(counts, "base_counts", "[" DNA "]", gene);
    const char *bases[] = {"A", "T", "G", "C"};
    for (int i = 0; i < 4; i++) {
        int count = field(counts, bases[i]);
        printf("%s ", bases[i]);
        for (int k = 0; k < count; k++) putchar('#');
        printf(" (%d)\n", count);
    }

    /* Step 9: joining sequences */
    char first[1024];
    call(first, "concat", "[" DNA ", " DNA "]", "ATG", "GCT");
    call(value, "concat", "[%s, " DNA "]", first, "TAA");
    printf("joined %s\n", letters(value, text));

    /* Step 10: a function of your own (gc_content and starts_with_atg, above main) */
    const char *sequences[] = {"ATGCCCGGGAAATTT", "GGCGCGCGCGCGCGC", "AAATTTAAATTTAAAT"};
    for (int i = 0; i < 3; i++) {
        const char *s = sequences[i];
        gc = gc_content(s);
        printf("summary length %s GC %s start %s\n", call(value, "len", "[" DNA "]", s),
               gc >= 0.6 ? "high" : gc >= 0.4 ? "medium" : "low", starts_with_atg(s));
    }

    bl_session_close(bl);
    return 0;
}
