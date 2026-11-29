# Situs Dokumentasi Maera

## tujuan
- mengembangkan situs dokumentasi berbasis vitepress dan tailwind 4

## Home

### Hero
- saya ingin hero terdiri atas 2 kolom
- kolom kiri: berisi title, subtitle, cta[1]
- kolom kanan: berisi snippet singkat untuk contoh penggunaan maera[2]
- beri efek animated glow ala SaaS untuk latar snippet nya. beri juga tekstur grid untuk latar belakang hero section 

[1] title: Declarative framework for building dashboard
    subtitle: Maera 
    CTA: get started, github

[2] app:
      title: Factory MQTT sensors
      theme: dark

    sources:
      broker_line1:
        type: mqtt
        url: wss://broker.example.com:8083/mqtt
        topic: factory/line1/telemetry
        path: data

    widgets:
      - type: gauge
        title: Pipe pressure
        bind: broker_line1.pressure
        min: 0
        max: 100
        unit: bar
        cols: 6
        rows: 2

### features
- berisi 4 card yang dilengkapi icon[1]

[1] card 1: keep it simple
            Maera handle widgets, routes, and error handling so you can focus on your whole system.
    card 2: Visually Rich 
            Maera has a lot of theme and templates. you just have copy, paste, and change the data sources. 
    card 3: Zero Boilerplate
            each dashboard is representing as a single maera file so you wont confused in deep nested folder