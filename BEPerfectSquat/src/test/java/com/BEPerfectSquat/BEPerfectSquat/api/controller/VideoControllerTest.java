package com.BEPerfectSquat.BEPerfectSquat.api.controller;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.springframework.core.io.ByteArrayResource;

import org.springframework.mock.web.MockMultipartFile;

import com.BEPerfectSquat.BEPerfectSquat.domain.entity.AnalysisSession;
import com.BEPerfectSquat.BEPerfectSquat.domain.entity.Video;
import com.BEPerfectSquat.BEPerfectSquat.domain.enums.AnalysisSessionState;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import com.BEPerfectSquat.BEPerfectSquat.domain.service.VideoService;
import com.BEPerfectSquat.BEPerfectSquat.infrastructure.service.StorageService;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(VideoController.class)
public class VideoControllerTest {
    @MockBean
    private VideoService videoService;

    @MockBean
    private StorageService storageService;

    @Autowired
    private MockMvc mockMvc;

    @Test
    void uploadThroughVideoEndpointIsNoLongerAvailable() throws Exception {
        // La subida se hace solo con POST /session/{id}/video
        MockMultipartFile file = new MockMultipartFile("file", "video.mp4", "video/mp4", "content".getBytes());

        mockMvc.perform(multipart("/video")
                .file(file)
                .param("sessionId", "1"))
                .andExpect(status().isMethodNotAllowed());

        verifyNoInteractions(videoService);
    }

    @Test
    void downloadWithoutProcessedVideoReturnsNotFound() throws Exception {
        when(videoService.getVideoBySessionId(eq(1L), anyString())).thenReturn(new Video());

        mockMvc.perform(get("/video/download/1"))
                .andExpect(status().isNotFound());
    }

    @ParameterizedTest
    @EnumSource(value = AnalysisSessionState.class, names = {"FINISHED", "ERROR"})
    void endedSessionNeverServesAVideo(AnalysisSessionState state) throws Exception {
        // Even if deleting the annotated file failed and its path is still stored for retention
        AnalysisSession session = new AnalysisSession();
        session.setState(state);
        Video video = new Video();
        video.setSession(session);
        video.setProcessedFilePath("/videos/a_analyzed.mp4");
        when(videoService.getVideoBySessionId(eq(1L), anyString())).thenReturn(video);

        mockMvc.perform(get("/video/download/1"))
                .andExpect(status().isNotFound());

        verifyNoInteractions(storageService);
    }

    @Test
    void sessionWithoutVideoReturnsNotFound() throws Exception {
        when(videoService.getVideoBySessionId(eq(1L), anyString())).thenReturn(null);

        mockMvc.perform(get("/video/download/1"))
                .andExpect(status().isNotFound());
    }

    @Test
    void processedVideoIsServedInlineForTheBrowserPlayer() throws Exception {
        Video video = new Video();
        video.setProcessedFilePath("/videos/a_analyzed.mp4");
        when(videoService.getVideoBySessionId(eq(1L), anyString())).thenReturn(video);
        when(storageService.loadAsResource("/videos/a_analyzed.mp4")).thenReturn(new ByteArrayResource("mp4".getBytes()));

        mockMvc.perform(get("/video/download/1"))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "video/mp4"))
                .andExpect(header().string("Content-Disposition", "inline; filename=\"processed_video.mp4\""));
    }
}
