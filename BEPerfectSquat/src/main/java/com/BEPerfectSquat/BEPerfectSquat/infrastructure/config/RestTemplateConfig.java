package com.BEPerfectSquat.BEPerfectSquat.infrastructure.config;

import java.time.Duration;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestTemplate;

@Configuration
public class RestTemplateConfig {

    // Python corta el análisis a PWR_MAX_ANALYSIS_SECONDS (600); el backend espera eso + 120 s antes de dar ANALYSIS_TIMEOUT
    @Bean
    public RestTemplate restTemplate(@Value("${pwr.analysis.read-timeout-seconds:720}") int readTimeoutSeconds) {
        // Sin timeouts, un servicio de Python colgado dejaría la sesión en PROCESSING para siempre
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofSeconds(5));
        requestFactory.setReadTimeout(Duration.ofSeconds(readTimeoutSeconds));
        return new RestTemplate(requestFactory);
    }
}
