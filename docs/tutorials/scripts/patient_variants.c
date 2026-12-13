/*
 * Variants: read, count, filter, place in genes and save, from C.
 * https://biolang.dev/docs/tutorials/variant-analysis.html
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

/* Item i of a list such as ["chr1","chr2"] or [8.3,22.1], without quotes. */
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

/* One number of a record: field({"snp":14,"indel":3}, "indel") is 3. */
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

static char *column(const char *table, const char *name) { return call("col", "[%s, \"%s\"]", table, name); }

/* How many rows of a table have this value in a column. */
static int count(const char *table, const char *name, const char *value) {
    char *matching = call("filter_by", "[%s, \"%s\", \"==\", \"%s\"]", table, name, value);
    int n = (int)number("nrow", matching);
    free(matching);
    return n;
}

/* Prints how often each of n values occurs in a column: "chr1 6, chr2 3". */
static void print_counts(const char *table, const char *name, int n, const char *values[]) {
    for (int i = 0; i < n; i++) printf("%s%s %d", i ? ", " : "", values[i], count(table, name, values[i]));
    printf("\n");
}

int main(void) {
    bl = bl_session_open();
    char a[64], b[64], c[64], d[64];

    /* Step 1: read the file */
    char *list = call("read_vcf", "[\"patient.vcf\"]");
    char *variants = call("to_table", "[%s]", list);
    char *chroms = column(variants, "chrom"), *positions = column(variants, "pos"), *refs = column(variants, "ref"),
         *alts = column(variants, "alt"), *quals = column(variants, "qual"), *genotypes = column(variants, "genotype");
    printf("variants %.0f\n", number("nrow", variants));
    printf("first %s:%s %s>%s\n", item(chroms, 0, a), item(positions, 0, b), item(refs, 0, c), item(alts, 0, d));
    printf("quality %.0f genotype %s\n", atof(item(quals, 0, a)), item(genotypes, 0, b));

    /* Step 2: what kinds are there? */
    char *stats = call("variant_stats", "[%s]", variants);
    printf("SNPs %.0f indels %.0f\n", field(stats, "snp"), field(stats, "indel"));
    printf("places with two new alleles %.0f\n", field(stats, "multiallelic"));

    /* Step 3: keep the calls you can trust */
    char *passed = call("filter_pass", "[%s]", variants);
    char *good = call("vcf_filter", "[%s, 30]", passed);
    printf("passed %.0f\n", number("nrow", passed));
    printf("quality 30 or more %.0f\n", number("nrow", good));

    /* Step 4: how many reads are behind each one? */
    char *depth = call("allele_freq", "[%s, \"DP\"]", good); /* the DP number of each variant */
    char *depth_table = call("table", "[{\"depth\": %s}]", depth);
    char *with_depth = call("bind_cols", "[%s, %s]", good, depth_table);
    char *few = call("filter_by", "[%s, \"depth\", \"<\", 10]", with_depth);
    char *few_chroms = column(few, "chrom"), *few_positions = column(few, "pos"), *few_depths = column(few, "depth");
    for (int i = 0; i < (int)number("nrow", few); i++)
        printf("too few reads %s:%s %.0f\n", item(few_chroms, i, a), item(few_positions, i, b), atof(item(few_depths, i, c)));
    char *kept = call("filter_by", "[%s, \"depth\", \">=\", 10]", with_depth);
    printf("mean depth %.1f\n", number("mean", depth));
    printf("kept %.0f\n", number("nrow", kept));

    /* Step 5: transitions and transversions */
    char *changes = call("variant_stats", "[%s]", kept);
    printf("transitions %.0f transversions %.0f ratio %.2f\n", field(changes, "transitions"),
           field(changes, "transversions"), field(changes, "ts_tv_ratio"));

    /* Step 6: one copy or both? */
    printf("genotypes ");
    print_counts(kept, "genotype", 3, (const char *[]){"0/1", "1/1", "1/2"});
    printf("heterozygous to homozygous %.2f\n", number("het_hom_ratio", kept));

    /* Step 7: count for each chromosome */
    print_counts(kept, "chrom", 3, (const char *[]){"chr1", "chr2", "chrX"});

    /* Step 8: which genes are they in? */
    const char *genes =
        "{\"$table\": {\"columns\": [\"gene\", \"chrom\", \"start\", \"end\"], \"rows\": ["
        "[\"GENE1\", \"chr1\", 10000, 10800], [\"GENE2\", \"chr1\", 12400, 14200],"
        "[\"GENE3\", \"chr2\", 23500, 26000], [\"GENE4\", \"chrX\", 33500, 35000]]}}";
    char *ends = column(kept, "pos"), places[2048] = "{\"$table\": {\"columns\": [\"start\", \"end\"], \"rows\": [";
    int n = (int)number("nrow", kept);
    for (int i = 0; i < n; i++) {
        int pos = atoi(item(ends, i, a));
        size_t at = strlen(places);
        snprintf(places + at, sizeof places - at, "%s[%d, %d]", i ? ", " : "", pos - 1, pos);
    }
    strcat(places, "]}}");
    char *placed = call("bind_cols", "[%s, %s]", kept, places);
    char *hits = call("bed_intersect", "[%s, %s, {\"keep_b\": true}]", placed, genes);
    printf("in a gene %.0f of %d\n", number("nrow", hits), n);
    print_counts(hits, "b_gene", 4, (const char *[]){"GENE1", "GENE2", "GENE3", "GENE4"});

    /* Step 9: save the good ones */
    char *written = call("write_vcf", "[%s, \"kept.vcf\"]", kept);
    char *saved = call("read_vcf", "[\"kept.vcf\"]");
    printf("saved %.0f variants\n", number("len", saved));

    char *all[] = {list, variants, chroms, positions, refs, alts, quals, genotypes, stats, passed, good, depth,
                   depth_table, with_depth, few, few_chroms, few_positions, few_depths, kept, changes, ends, placed,
                   hits, written, saved};
    for (size_t i = 0; i < sizeof all / sizeof *all; i++) free(all[i]);
    bl_session_close(bl);
    return 0;
}
