/*
 * Databases: one mutation, the one behind sickle cell, in six of them, from C.
 * https://biolang.dev/docs/tutorials/databases.html
 *
 * Values cross as JSON text. Each call takes its arguments as a JSON array
 * and gives a new value.
 */
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "biolang.h"

static uint64_t bl; /* the session */

/*
 * Calls a builtin and gives its answer, {"ok":true,"value":...}, as JSON text.
 * The arguments are written as printf does. Free it with bl_string_free().
 */
static char *call(const char *name, const char *format, ...) {
    char arguments[2048];
    va_list list;
    va_start(list, format);
    vsnprintf(arguments, sizeof arguments, format, list);
    va_end(list);
    char *answer = bl_call(bl, name, arguments);
    if (!answer || strstr(answer, "\"ok\":false")) {
        fprintf(stderr, "%s failed: %s\n", name, answer ? answer : "no result");
        exit(1);
    }
    return answer;
}

/*
 * Copies the text of the first "name":"..." in JSON to out, and gives the
 * place behind it, or NULL when there is none. \n becomes a line end.
 */
static const char *text_of(const char *json, const char *name, char *out, size_t size) {
    char key[64];
    snprintf(key, sizeof key, "\"%s\":\"", name);
    const char *from = strstr(json, key);
    size_t n = 0;
    if (from) {
        for (from += strlen(key); *from && *from != '"'; from++) {
            char c = *from;
            if (c == '\\') c = *++from == 'n' ? '\n' : *from;
            if (n + 1 < size) out[n++] = c;
        }
    }
    out[n] = '\0';
    return from;
}

/* The protein of some bases, without the stop at its end. */
static void translate(const char *bases, char *out, size_t size) {
    char *answer = call("translate", "[{\"$dna\": \"%s\"}]", bases);
    text_of(answer, "$protein", out, size);
    out[strcspn(out, "*")] = '\0';
    bl_string_free(answer);
}

int main(void) {
    bl = bl_session_open();
    char a[512], b[512], c[512], d[512];

    /* Step 1: the gene at NCBI */
    char *found = call("ncbi_search", "[\"gene\", \"HBB[sym] AND human[orgn]\", 5]"); /* ["3043",...] */
    char *ids = strchr(found, '[') + 1;
    *strchr(ids, ']') = '\0';
    for (char *id = strtok(ids, "\","); id; id = strtok(NULL, "\",")) {
        char *gene = call("ncbi_summary", "[\"%s\", \"gene\"]", id);
        text_of(gene, "name", a, sizeof a);
        text_of(gene, "maplocation", b, sizeof b);
        text_of(gene, "description", c, sizeof c);
        printf("%s %s %s %s\n", id, a, b, c);
        bl_string_free(gene);
    }
    bl_string_free(found);

    /* Step 2: its place in the genome, from Ensembl */
    char transcript[64];
    char *gene = call("ensembl_symbol", "[\"human\", \"HBB\"]");
    text_of(gene, "id", a, sizeof a);
    text_of(gene, "chromosome", b, sizeof b);
    text_of(gene, "canonical_transcript", transcript, sizeof transcript);
    printf("%s chromosome %s, %s strand\n", a, b, strstr(gene, "\"strand\":1") ? "forward" : "reverse");
    printf("main transcript %s\n", transcript);
    bl_string_free(gene);

    /* Step 3: the bases that code for the protein */
    char cds[1024];
    char *sequence = call("ensembl_sequence", "[\"%s\", \"cds\"]", transcript);
    text_of(sequence, "seq", cds, sizeof cds);
    printf("%zu bases %.21s ... %s\n", strlen(cds), cds, cds + strlen(cds) - 3);
    bl_string_free(sequence);

    /* Step 4: translate them, and compare with the protein in UniProt */
    char protein[512], fasta[1024], letters[1024] = "";
    translate(cds, protein, sizeof protein);
    char *answer = call("uniprot_fasta", "[\"P68871\"]");
    text_of(answer, "value", fasta, sizeof fasta);
    strtok(fasta, "\n"); /* the header line */
    for (char *line; (line = strtok(NULL, "\n"));) strcat(letters, line);
    printf("%zu amino acids %.10s same as UniProt: %s\n", strlen(protein), protein, strcmp(protein, letters) ? "no" : "yes");
    bl_string_free(answer);

    /* Step 5: what the protein does */
    char *entry = call("uniprot_entry", "[\"P68871\"]");
    text_of(entry, "name", a, sizeof a);
    text_of(entry, "organism", b, sizeof b);
    text_of(entry, "function", c, sizeof c);
    printf("%s, %s\n%s\n", a, b, c);
    bl_string_free(entry);

    /* Step 6: change one base, A to T, and translate again */
    char changed[1024], sickle[512];
    strcpy(changed, cds);
    changed[19] = 'T';
    translate(changed, sickle, sizeof sickle);
    printf("codon 7 %.3s to %.3s\n", cds + 18, changed + 18);
    printf("amino acid 7 %c to %c\n", protein[6], sickle[6]);

    /* Step 7: what Ensembl predicts for the same change in the genome */
    char *variant = call("ensembl_vep", "[\"11:g.5227002T>A\"]");
    text_of(variant, "allele_string", a, sizeof a);
    const char *effect = strstr(variant, "\"transcript_consequences\"");
    while ((effect = strchr(effect + 1, '{'))) {
        text_of(effect, "transcript_id", b, sizeof b);
        if (strcmp(b, transcript)) continue;
        const char *terms = strstr(effect, "\"consequences\":[") + strlen("\"consequences\":[");
        text_of(effect, "impact", c, sizeof c);
        printf("%s %.*s %s\n", a, (int)strcspn(terms + 1, "\""), terms + 1, c);
    }
    bl_string_free(variant);

    /* Step 8: what UniProt knows about that place */
    char *features = call("uniprot_features", "[\"P68871\"]");
    const char *feature = strchr(features, '[');
    while ((feature = strchr(feature + 1, '{'))) {
        text_of(feature, "type", a, sizeof a);
        text_of(feature, "location", b, sizeof b);
        text_of(feature, "description", c, sizeof c);
        if (!strcmp(a, "Natural variant") && !strcmp(b, "7..7")) printf("%s\n", c);
    }
    bl_string_free(features);

    /* Step 9: the KEGG pathways the gene is in */
    char *links = call("kegg_link", "[\"pathway\", \"hsa:3043\"]");
    for (const char *link = links; (link = text_of(link, "target", a, sizeof a));) {
        const char *pathway = a + strlen("path:");
        char *text = call("kegg_get", "[\"%s\"]", pathway);
        text_of(text, "value", d, sizeof d); /* its start is enough */
        strtok(d, "\n");
        const char *name = strtok(NULL, "\n") + strlen("NAME"); /* the second line of the entry */
        printf("%s %s\n", pathway, name + strspn(name, " "));
        bl_string_free(text);
    }
    bl_string_free(links);

    /* Step 10: the structure of the changed protein, and the paper that found the difference */
    char *structure = call("pdb_entry", "[\"2HBS\"]");
    text_of(structure, "title", a, sizeof a);
    printf("%s, %g angstrom\n", a, atof(strstr(structure, "\"resolution\":") + strlen("\"resolution\":")));
    bl_string_free(structure);
    char *paper = call("ncbi_summary", "[\"13369537\", \"pubmed\"]");
    text_of(paper, "source", a, sizeof a);
    text_of(paper, "pubdate", b, sizeof b);
    text_of(paper, "title", c, sizeof c);
    printf("%s %.4s: %s\n", a, b, c);
    bl_string_free(paper);

    bl_session_close(bl);
    return 0;
}
