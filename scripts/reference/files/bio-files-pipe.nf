nextflow.enable.dsl=2

params.reads = "data/*_{1,2}.fq.gz"
params.outdir = "results"

process FASTQC {
    container 'biocontainers/fastqc:0.12.1'
    cpus 2
    memory '4 GB'
    time '1h'

    input:
    tuple val(sample), path(reads)

    output:
    path "*_fastqc.zip"

    script:
    """
    fastqc ${reads}
    """
}

process MULTIQC {
    container 'multiqc/multiqc:1.21'

    input:
    path reports

    output:
    path "multiqc_report.html"

    script:
    """
    multiqc .
    """
}

workflow {
    reads_ch = Channel.fromFilePairs(params.reads)
    FASTQC(reads_ch)
    MULTIQC(FASTQC.out.collect())
}
