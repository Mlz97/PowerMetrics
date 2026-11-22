package com.BEPerfectSquat.BEPerfectSquat;

import static org.hamcrest.Matchers.hasKey;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.endsWith;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Stream;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.mock.mockito.SpyBean;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import com.BEPerfectSquat.BEPerfectSquat.domain.enums.AnalysisErrorCode;
import com.BEPerfectSquat.BEPerfectSquat.domain.exception.AnalysisFailedException;
import com.BEPerfectSquat.BEPerfectSquat.domain.repository.VideoRepository;
import com.BEPerfectSquat.BEPerfectSquat.domain.service.VideoRetentionJob;
import com.BEPerfectSquat.BEPerfectSquat.infrastructure.client.AnalysisClient;
import com.BEPerfectSquat.BEPerfectSquat.infrastructure.client.dto.PythonAnalysisResponse;
import com.BEPerfectSquat.BEPerfectSquat.infrastructure.service.StorageException;
import com.BEPerfectSquat.BEPerfectSquat.infrastructure.service.StorageService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.servlet.http.Cookie;

/** Upload -> background analysis -> polling, against the real H2 schema (Flyway) and a temp storage dir. */
@SpringBootTest
@AutoConfigureMockMvc
class SessionLifecycleIntegrationTest {
    private static final Path STORAGE;

    static {
        try {
            STORAGE = Files.createTempDirectory("pwr-lifecycle-");
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("pwr.storage.dir", STORAGE::toString);
        registry.add("pwr.rate-limit.upload-per-hour", () -> "1000");
        registry.add("pwr.rate-limit.upload-per-day", () -> "1000");
        registry.add("pwr.rate-limit.create-per-hour", () -> "1000");
        registry.add("pwr.rate-limit.general-per-minute", () -> "1000");
    }

    @AfterAll
    static void removeStorage() throws IOException {
        try (Stream<Path> files = Files.walk(STORAGE)) {
            for (Path p : files.sorted(Comparator.reverseOrder()).toList()) {
                Files.deleteIfExists(p);
            }
        }
    }

    @MockBean
    private AnalysisClient analysisClient;

    @SpyBean
    private StorageService storageService;

    @Autowired
    private VideoRepository videoRepository;

    @Autowired
    private MockMvc mockMvc;

    private final ObjectMapper mapper = new ObjectMapper();
    private final Cookie owner = new Cookie("pwr_cid", UUID.randomUUID().toString());

    private long createSession() throws Exception {
        String body = mockMvc.perform(post("/session").cookie(owner))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return mapper.readTree(body).get("id").asLong();
    }

    private void upload(long id) throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "squat.mp4", "video/mp4", "video-bytes".getBytes());
        mockMvc.perform(multipart("/session/" + id + "/video").file(file).param("weightKg", "100").cookie(owner))
                .andExpect(status().isAccepted());
    }

    private JsonNode waitForEnd(long id) throws Exception {
        long deadline = System.currentTimeMillis() + 10_000;
        while (true) {
            String body = mockMvc.perform(get("/session/" + id).cookie(owner))
                    .andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString();
            JsonNode session = mapper.readTree(body);
            String state = session.get("state").asText();
            if (state.equals("FINISHED") || state.equals("ERROR")) {
                return session;
            }
            if (System.currentTimeMillis() > deadline) {
                throw new AssertionError("Session " + id + " still " + state);
            }
            Thread.sleep(50);
        }
    }

    private void assertNoVideoLeft(long id) throws Exception {
        mockMvc.perform(get("/video").param("sessionId", String.valueOf(id)).cookie(owner))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.filePath").value(nullValue()))
                .andExpect(jsonPath("$.processedFilePath").value(nullValue()));
        mockMvc.perform(get("/video/download/" + id).cookie(owner))
                .andExpect(status().isNotFound());
    }

    // Python writes the annotated video next to the original and returns its path
    private void analysisWritesAnnotatedVideo(AtomicReference<Path> original, AtomicReference<Path> annotated) {
        when(analysisClient.analyzeVideo(anyLong(), anyString(), any(), any())).thenAnswer(invocation -> {
            Path uploaded = Path.of(invocation.getArgument(1, String.class));
            assertTrue(Files.exists(uploaded));
            Path out = uploaded.resolveSibling(uploaded.getFileName().toString().replace(".mp4", "_analyzed.mp4"));
            Files.writeString(out, "annotated");
            original.set(uploaded);
            annotated.set(out);
            PythonAnalysisResponse response = new PythonAnalysisResponse();
            response.setTotalReps(3);
            response.setValidReps(2);
            response.setProcessedVideoFilePath(out.toString());
            return response;
        });
    }

    @Test
    void finishedSessionKeepsTheMetricsButNotTheVideos() throws Exception {
        AtomicReference<Path> original = new AtomicReference<>();
        AtomicReference<Path> annotated = new AtomicReference<>();
        analysisWritesAnnotatedVideo(original, annotated);
        long id = createSession();

        upload(id);
        waitForEnd(id);

        mockMvc.perform(get("/session/" + id).cookie(owner))
                .andExpect(jsonPath("$.state").value("FINISHED"))
                .andExpect(jsonPath("$.totalReps").value(3))
                .andExpect(jsonPath("$.validReps").value(2))
                .andExpect(jsonPath("$.weightKg").value(100.0))
                .andExpect(jsonPath("$.errorCode").value(nullValue()));
        assertFalse(Files.exists(original.get()));
        assertFalse(Files.exists(annotated.get()));
        assertNoVideoLeft(id);
    }

    @Test
    void undeletableAnnotatedVideoKeepsTheResultAndRetentionPurgesItLater() throws Exception {
        AtomicReference<Path> original = new AtomicReference<>();
        AtomicReference<Path> annotated = new AtomicReference<>();
        analysisWritesAnnotatedVideo(original, annotated);
        doThrow(new StorageException("No se pudo borrar el archivo"))
                .when(storageService).delete(endsWith("_analyzed.mp4"));
        long id = createSession();

        upload(id);
        waitForEnd(id);

        mockMvc.perform(get("/session/" + id).cookie(owner))
                .andExpect(jsonPath("$.state").value("FINISHED"))
                .andExpect(jsonPath("$.totalReps").value(3))
                .andExpect(jsonPath("$.errorCode").value(nullValue()));
        assertFalse(Files.exists(original.get()));
        assertTrue(Files.exists(annotated.get()));
        mockMvc.perform(get("/video").param("sessionId", String.valueOf(id)).cookie(owner))
                .andExpect(jsonPath("$.filePath").value(nullValue()))
                .andExpect(jsonPath("$.processedFilePath").value(annotated.get().toString()));
        mockMvc.perform(get("/video/download/" + id).cookie(owner))
                .andExpect(status().isNotFound());

        // The retention job is the safety net: it finds the row although the original path is already null
        reset(storageService);
        new VideoRetentionJob(videoRepository, storageService, -1).purgeExpiredVideos();

        assertFalse(Files.exists(annotated.get()));
        assertNoVideoLeft(id);
        mockMvc.perform(get("/session/" + id).cookie(owner))
                .andExpect(jsonPath("$.state").value("FINISHED"))
                .andExpect(jsonPath("$.totalReps").value(3));
    }

    @Test
    void rejectedVideoEndsInErrorWithItsReason() throws Exception {
        AtomicReference<Path> original = new AtomicReference<>();
        when(analysisClient.analyzeVideo(anyLong(), anyString(), any(), any())).thenAnswer(invocation -> {
            original.set(Path.of(invocation.getArgument(1, String.class)));
            throw new AnalysisFailedException(AnalysisErrorCode.NO_VIDEO_TRACK, "no video track", null);
        });
        long id = createSession();

        upload(id);
        waitForEnd(id);

        assertFalse(Files.exists(original.get()));
        assertNoVideoLeft(id);

        mockMvc.perform(get("/session/" + id).cookie(owner))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("ERROR"))
                .andExpect(jsonPath("$.errorCode").value("NO_VIDEO_TRACK"));
        mockMvc.perform(get("/session").cookie(owner))
                .andExpect(jsonPath("$[0].id").value(id))
                .andExpect(jsonPath("$[0].errorCode").value("NO_VIDEO_TRACK"));
    }

    @Test
    void newSessionHasNoErrorCode() throws Exception {
        long id = createSession();

        mockMvc.perform(get("/session/" + id).cookie(owner))
                .andExpect(jsonPath("$.state").value("WAITING"))
                .andExpect(jsonPath("$", hasKey("errorCode")))
                .andExpect(jsonPath("$.errorCode").value(nullValue()));
    }
}
