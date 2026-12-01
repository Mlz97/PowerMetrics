package com.BEPerfectSquat.BEPerfectSquat.domain.service;

import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.UUID;
import java.util.stream.Stream;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.task.TaskRejectedException;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import com.BEPerfectSquat.BEPerfectSquat.domain.entity.AnalysisSession;
import com.BEPerfectSquat.BEPerfectSquat.domain.entity.Video;
import com.BEPerfectSquat.BEPerfectSquat.domain.enums.AnalysisSessionState;
import com.BEPerfectSquat.BEPerfectSquat.domain.enums.ExerciseType;
import com.BEPerfectSquat.BEPerfectSquat.domain.model.AnalysisParameters;
import com.BEPerfectSquat.BEPerfectSquat.domain.repository.AnalysisSessionRepository;
import com.BEPerfectSquat.BEPerfectSquat.domain.repository.VideoRepository;

import jakarta.servlet.http.Cookie;

/** Sessions left in PROCESSING by a restart, against the real H2 schema and a temp storage dir. */
@SpringBootTest
@AutoConfigureMockMvc
class InterruptedAnalysisRecoveryTest {
    private static final Path STORAGE;

    static {
        try {
            STORAGE = Files.createTempDirectory("pwr-recovery-");
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("pwr.storage.dir", STORAGE::toString);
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
    private AnalysisRunner analysisRunner;

    @Autowired
    private InterruptedAnalysisRecovery recovery;

    @Autowired
    private AnalysisSessionRepository sessionRepository;

    @Autowired
    private VideoRepository videoRepository;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ConfigurableApplicationContext context;

    private final Cookie owner = new Cookie("pwr_cid", UUID.randomUUID().toString());

    private Path videoFile(String name) throws IOException {
        return Files.writeString(STORAGE.resolve(UUID.randomUUID() + "-" + name), "video");
    }

    // A session the previous run left in PROCESSING; uploadedAt decides whether it belongs to the previous run
    private AnalysisSession processingSession(String filePath, String processedPath, LocalDateTime uploadedAt) {
        AnalysisSession session = new AnalysisSession();
        session.setOwnerId(owner.getValue());
        session.setExerciseType(ExerciseType.VERTICAL_JUMP);
        session.setState(AnalysisSessionState.PROCESSING);
        session.setCreatedAt(uploadedAt);
        session.setBodyWeightKg(80.0);
        session.setHeightCm(180.0);
        session = sessionRepository.save(session);
        Video video = new Video();
        video.setFilePath(filePath);
        video.setProcessedFilePath(processedPath);
        video.setUploadedAt(uploadedAt);
        video.setSession(session);
        session.setVideo(video);
        videoRepository.save(video);
        return session;
    }

    private static LocalDateTime beforeRestart() {
        return LocalDateTime.now().minusHours(1);
    }

    private void expectState(long id, String state) throws Exception {
        mockMvc.perform(get("/session/" + id).cookie(owner))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value(state));
    }

    private void expectInterrupted(long id) throws Exception {
        mockMvc.perform(get("/session/" + id).cookie(owner))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("ERROR"))
                .andExpect(jsonPath("$.errorCode").value("ANALYSIS_INTERRUPTED"));
        mockMvc.perform(get("/video").param("sessionId", String.valueOf(id)).cookie(owner))
                .andExpect(jsonPath("$.filePath").value(nullValue()))
                .andExpect(jsonPath("$.processedFilePath").value(nullValue()));
        mockMvc.perform(get("/video/download/" + id).cookie(owner))
                .andExpect(status().isNotFound());
    }

    @Test
    void sessionWhoseVideoIsStillOnDiskIsQueuedAgain() throws Exception {
        Path original = videoFile("a.mp4");
        AnalysisSession session = processingSession(original.toString(), null, beforeRestart());

        recovery.recoverInterruptedSessions();

        verify(analysisRunner).analyze(session.getId(), original.toString(), ExerciseType.VERTICAL_JUMP,
                new AnalysisParameters(null, 80.0, 180.0));
        expectState(session.getId(), "PROCESSING");
        mockMvc.perform(get("/session/" + session.getId()).cookie(owner))
                .andExpect(jsonPath("$.errorCode").value(nullValue()));
        assertTrue(Files.exists(original));
    }

    @Test
    void sessionWhoseVideoIsGoneEndsInterruptedAndLeavesNoFiles() throws Exception {
        Path annotated = videoFile("b_analyzed.mp4");
        AnalysisSession session = processingSession(STORAGE.resolve("gone.mp4").toString(), annotated.toString(),
                beforeRestart());

        recovery.recoverInterruptedSessions();

        verify(analysisRunner, never()).analyze(eq(session.getId()), anyString(), any(), any());
        expectInterrupted(session.getId());
        assertFalse(Files.exists(annotated));
    }

    @Test
    void sessionTheQueueRejectsEndsInterruptedAndItsVideoIsDeleted() throws Exception {
        Path original = videoFile("c.mp4");
        AnalysisSession session = processingSession(original.toString(), null, beforeRestart());
        doThrow(new TaskRejectedException("queue full"))
                .when(analysisRunner).analyze(eq(session.getId()), anyString(), any(), any());

        recovery.recoverInterruptedSessions();

        expectInterrupted(session.getId());
        assertFalse(Files.exists(original));
    }

    @Test
    void sessionWithoutVideoRowEndsInterrupted() throws Exception {
        AnalysisSession session = new AnalysisSession();
        session.setOwnerId(owner.getValue());
        session.setState(AnalysisSessionState.PROCESSING);
        session.setCreatedAt(beforeRestart());
        session = sessionRepository.save(session);

        recovery.recoverInterruptedSessions();

        mockMvc.perform(get("/session/" + session.getId()).cookie(owner))
                .andExpect(jsonPath("$.state").value("ERROR"))
                .andExpect(jsonPath("$.errorCode").value("ANALYSIS_INTERRUPTED"));
    }

    @Test
    void uploadAcceptedByThisRunIsLeftAlone() throws Exception {
        // Already queued by this run: queuing it again would analyze it twice
        Path original = videoFile("d.mp4");
        AnalysisSession session = processingSession(original.toString(), null, LocalDateTime.now().plusSeconds(1));

        recovery.recoverInterruptedSessions();

        verify(analysisRunner, never()).analyze(eq(session.getId()), anyString(), any(), any());
        expectState(session.getId(), "PROCESSING");
        assertTrue(Files.exists(original));
    }

    @Test
    void endedAndWaitingSessionsAreLeftAlone() throws Exception {
        AnalysisSession finished = new AnalysisSession();
        finished.setOwnerId(owner.getValue());
        finished.setState(AnalysisSessionState.FINISHED);
        finished.setTotalReps(4);
        finished = sessionRepository.save(finished);
        AnalysisSession waiting = new AnalysisSession();
        waiting.setOwnerId(owner.getValue());
        waiting = sessionRepository.save(waiting);

        recovery.recoverInterruptedSessions();

        mockMvc.perform(get("/session/" + finished.getId()).cookie(owner))
                .andExpect(jsonPath("$.state").value("FINISHED"))
                .andExpect(jsonPath("$.totalReps").value(4))
                .andExpect(jsonPath("$.errorCode").value(nullValue()));
        expectState(waiting.getId(), "WAITING");
        verify(analysisRunner, never()).analyze(eq(finished.getId()), anyString(), any(), any());
        verify(analysisRunner, never()).analyze(eq(waiting.getId()), anyString(), any(), any());
    }

    @Test
    void recoveryRunsWhenTheApplicationIsReady() throws Exception {
        Path original = videoFile("e.mp4");
        AnalysisSession session = processingSession(original.toString(), null, beforeRestart());

        context.publishEvent(new ApplicationReadyEvent(new SpringApplication(), new String[0], context, Duration.ZERO));

        verify(analysisRunner).analyze(eq(session.getId()), eq(original.toString()), eq(ExerciseType.VERTICAL_JUMP), any());
        expectState(session.getId(), "PROCESSING");
    }
}
